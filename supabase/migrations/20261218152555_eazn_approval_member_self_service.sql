create table eazn_private.approval_admins (
 organization_id uuid primary key references public.eazn_approval_organizations on delete cascade,
 user_id uuid not null references auth.users on delete cascade
);
create index approval_admins_user on eazn_private.approval_admins(user_id);
create table eazn_private.approval_invitations (
 id uuid primary key default gen_random_uuid(),
 organization_id uuid not null references public.eazn_approval_organizations on delete cascade,
 email text not null check (length(email) between 3 and 254),
 role text not null check (role in ('requester','reviewer')),
 expires_at timestamptz not null default (now()+interval '7 days'),
 unique(organization_id,email)
);
create index approval_invitations_email on eazn_private.approval_invitations(email);
alter table eazn_private.approval_admins enable row level security;
alter table eazn_private.approval_invitations enable row level security;
revoke all on eazn_private.approval_admins,eazn_private.approval_invitations from public,anon,authenticated;

create function eazn_private.manage_approval_members(actor uuid, cmd text, data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 own_email text; org uuid; recipient text; requested_role text; target uuid; label text;
 inv eazn_private.approval_invitations%rowtype;
begin
 select lower(email) into own_email from auth.users where id=actor and email_confirmed_at is not null;
 if own_email is null then return jsonb_build_object('error','Use a confirmed EazN account.'); end if;
 if cmd='list' then
  return jsonb_build_object('workspaces',coalesce((
   select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name)) from public.eazn_approval_organizations o
   join eazn_private.approval_admins a on a.organization_id=o.id where a.user_id=actor),'[]'::jsonb),
   'invites',coalesce((select jsonb_agg(to_jsonb(i)) from (
    select v.id,o.name,v.role,v.expires_at from eazn_private.approval_invitations v
    join public.eazn_approval_organizations o on o.id=v.organization_id
    where v.email=own_email and v.expires_at>now() order by v.expires_at limit 30)i),'[]'::jsonb));
 end if;
 if cmd='create' then
  label:=btrim(data->>'name');org:=(data->>'id')::uuid;
  if org is null or label is null or length(label) not between 1 and 100 then return jsonb_build_object('error','Enter a workspace name.');end if;
  perform pg_advisory_xact_lock(hashtextextended('eazn:create:'||actor::text,0));
  if exists(select 1 from eazn_private.approval_admins a join public.eazn_approval_organizations o on o.id=a.organization_id where o.id=org and a.user_id=actor and o.name=label)
  then return jsonb_build_object('ok',true);end if;
  if (select count(*) from eazn_private.approval_admins where user_id=actor)>=10 then return jsonb_build_object('error','Workspace limit reached.');end if;
  insert into public.eazn_approval_organizations(id,name) values(org,label);
  insert into eazn_private.approval_admins values(org,actor);
  insert into public.eazn_approval_members values(org,actor,'reviewer');
  return jsonb_build_object('ok',true);
 end if;
 if cmd in ('accept','decline') then
  -- Match the signed-in verified email; an invitation ID alone is not authorization.
  select * into inv from eazn_private.approval_invitations where id=(data->>'id')::uuid and email=own_email and expires_at>now() for update;
  if not found then return jsonb_build_object('error','This invitation is no longer available.');end if;
  if cmd='accept' then
   insert into public.eazn_approval_members values(inv.organization_id,actor,inv.role) on conflict(organization_id,user_id) do nothing;
  end if;
  delete from eazn_private.approval_invitations where id=inv.id;
  return jsonb_build_object('ok',true);
 end if;
 org:=(data->>'org')::uuid;
 if not exists(select 1 from eazn_private.approval_admins where organization_id=org and user_id=actor)
 then return jsonb_build_object('error','Only this workspace’s admin can manage its members.');end if;
 perform pg_advisory_xact_lock(hashtextextended('eazn:members:'||org::text,0));
 if cmd='members' then
  return jsonb_build_object('members',coalesce((select jsonb_agg(to_jsonb(m)) from (
   select m.user_id,u.email,m.role,m.user_id=actor as admin from public.eazn_approval_members m
   join auth.users u on u.id=m.user_id where m.organization_id=org order by u.email limit 100)m),'[]'::jsonb),
   'invites',coalesce((select jsonb_agg(to_jsonb(v)) from (
   select id,email,role,expires_at from eazn_private.approval_invitations where organization_id=org and expires_at>now()
   order by expires_at limit 50)v),'[]'::jsonb));
 end if;
 requested_role:=data->>'role';
 if cmd='invite' then
  recipient:=lower(btrim(data->>'email'));
  if recipient is null or length(recipient)>254 or recipient!~'^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or recipient=own_email
     or requested_role is null or requested_role not in ('requester','reviewer') then return jsonb_build_object('error','Enter a teammate’s EazN email and role.');end if;
  if exists(select 1 from public.eazn_approval_members m join auth.users u on u.id=m.user_id where m.organization_id=org and lower(u.email)=recipient)
  then return jsonb_build_object('error','This teammate is already a member. Change their role in Members.');end if;
  delete from eazn_private.approval_invitations where organization_id=org and expires_at<=now();
  if (select count(*) from eazn_private.approval_invitations where organization_id=org)>=50
     or (select count(*) from public.eazn_approval_members where organization_id=org)>=100
  then return jsonb_build_object('error','Member or invitation limit reached.');end if;
  insert into eazn_private.approval_invitations(organization_id,email,role) values(org,recipient,requested_role)
   on conflict(organization_id,email) do update set role=excluded.role,expires_at=excluded.expires_at;
  return jsonb_build_object('ok',true);
 end if;
 if cmd='cancel_invite' then
  delete from eazn_private.approval_invitations where id=(data->>'id')::uuid and organization_id=org;
  return jsonb_build_object('ok',true);
 end if;
 target:=(data->>'id')::uuid;
 if target is null or target=actor then return jsonb_build_object('error','The workspace owner cannot be changed here.');end if;
 if cmd='role' and requested_role in ('requester','reviewer') then
  update public.eazn_approval_members set role=requested_role where organization_id=org and user_id=target;
 elsif cmd='remove' then
  delete from public.eazn_approval_members where organization_id=org and user_id=target;
 else
  return jsonb_build_object('error','Unknown member action.');
 end if;
 if not found then return jsonb_build_object('error','This teammate is no longer a member.');end if;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function eazn_private.manage_approval_members(uuid,text,jsonb) from public,anon,authenticated;
grant usage on schema eazn_private to service_role;
grant execute on function eazn_private.manage_approval_members(uuid,text,jsonb) to service_role;
create function public.eazn_manage_approval_members(p_actor uuid,p_cmd text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select eazn_private.manage_approval_members(p_actor,p_cmd,p_data)
$$;
revoke all on function public.eazn_manage_approval_members(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.eazn_manage_approval_members(uuid,text,jsonb) to service_role;
