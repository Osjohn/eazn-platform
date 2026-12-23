begin;
create table eazn_private.workspace_blocked (
 email text primary key,
 blocked_at timestamptz not null default now()
);
create table eazn_private.sponsored_approval_invites (
 invite_id uuid primary key references eazn_private.approval_invitations(id) on delete cascade on update cascade,
 invited_by uuid not null references auth.users(id)
);
create table eazn_private.delegated_workspace_access (
 organization_id uuid not null,
 user_id uuid not null,
 granted_email text not null,
 accepted_at timestamptz not null default now(),
 primary key(organization_id,user_id),
 foreign key(organization_id,user_id) references public.eazn_approval_members(organization_id,user_id) on delete cascade
);
create index delegated_workspace_access_by_user on eazn_private.delegated_workspace_access(user_id,granted_email);
alter table eazn_private.workspace_blocked enable row level security;
alter table eazn_private.sponsored_approval_invites enable row level security;
alter table eazn_private.delegated_workspace_access enable row level security;
revoke all on eazn_private.workspace_blocked,eazn_private.sponsored_approval_invites,eazn_private.delegated_workspace_access
 from public,anon,authenticated,service_role;

-- A manual platform owner/admin can sponsor access only for an approvals workspace they administer.
create function eazn_private.can_sponsor_invite(p_actor uuid,p_org uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join eazn_private.approval_admins a on a.user_id=u.id
 join public.eazn_approval_organizations o on o.id=a.organization_id
 cross join eazn_private.workspace_access_settings s
 where u.id=p_actor and o.id=p_org and o.archived_at is null
   and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
   and not exists(select 1 from eazn_private.workspace_blocked b where b.email=lower(u.email))
   and (u.id=s.owner_id or exists(select 1 from eazn_private.workspace_approved p where p.email=lower(u.email))))
$$;
revoke all on function eazn_private.can_sponsor_invite(uuid,uuid) from public,anon,authenticated,service_role;
create function eazn_private.sponsor_new_approval_invite() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if eazn_private.can_sponsor_invite(new.actor_id,new.organization_id) then
  if (select count(*) from public.eazn_approval_members m where m.organization_id=new.organization_id and m.archived_at is null)
   + (select count(*) from eazn_private.approval_invitations i where i.organization_id=new.organization_id and i.expires_at>now())>250
   then raise exception 'This workspace has reached its member and invitation limit' using errcode='22023';end if;
  insert into eazn_private.sponsored_approval_invites(invite_id,invited_by) values(new.invite_id,new.actor_id);
 end if;
 return new;
end $$;
revoke all on function eazn_private.sponsor_new_approval_invite() from public,anon,authenticated,service_role;
create trigger eazn_sponsor_new_approval_invite after insert on eazn_private.approval_email_outbox
 for each row execute function eazn_private.sponsor_new_approval_invite();

create function eazn_private.clear_replaced_sponsored_invite() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.id is distinct from old.id then delete from eazn_private.sponsored_approval_invites where invite_id=old.id;end if;
 return new;
end $$;
revoke all on function eazn_private.clear_replaced_sponsored_invite() from public,anon,authenticated,service_role;
create trigger eazn_clear_replaced_sponsored_invite before update of id on eazn_private.approval_invitations
 for each row execute function eazn_private.clear_replaced_sponsored_invite();

create or replace function eazn_private.workspace_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((
  select exists(select 1 from auth.users u where u.id=p_user
    and (u.banned_until is null or u.banned_until<=now())
    and (u.id=s.owner_id or not exists(select 1 from eazn_private.workspace_blocked b where b.email=lower(u.email)))
    and (not s.enforced or (u.email_confirmed_at is not null and (
      u.id=s.owner_id
      or exists(select 1 from eazn_private.workspace_approved a where a.email=lower(u.email))
      or exists(select 1 from eazn_private.delegated_workspace_access d
        join public.eazn_approval_members m using(organization_id,user_id)
        join public.eazn_approval_organizations o on o.id=d.organization_id
        where d.user_id=u.id and d.granted_email=lower(u.email) and m.archived_at is null and o.archived_at is null)
    )))
  )
  from eazn_private.workspace_access_settings s
 ),false)
$$;

-- Only a verified account matching the invitation address gets a preview.
create function eazn_private.list_sponsored_invites(p_actor uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.expires_at,x.id),'[]'::jsonb) from (
  select i.id,o.name,i.role,i.expires_at from auth.users u
  join eazn_private.approval_invitations i on i.email=lower(u.email)
  join eazn_private.sponsored_approval_invites sp on sp.invite_id=i.id
  join public.eazn_approval_organizations o on o.id=i.organization_id
  where u.id=p_actor and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<=now()) and i.expires_at>now() and o.archived_at is null
    and not exists(select 1 from eazn_private.workspace_blocked b where b.email=lower(u.email))
    and eazn_private.can_sponsor_invite(sp.invited_by,i.organization_id)
  order by i.expires_at,i.id limit 250
 ) x
$$;
revoke all on function eazn_private.list_sponsored_invites(uuid) from public,anon,authenticated,service_role;

create or replace function eazn_private.workspace_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('allowed',v.allowed,'admin',coalesce(s.owner_id=auth.uid() and v.allowed,false),'restricted',s.enforced,
   'invites',case when not v.allowed then eazn_private.list_sponsored_invites(auth.uid()) else '[]'::jsonb end)
 from eazn_private.workspace_access_settings s cross join lateral (select eazn_private.workspace_allowed(auth.uid()) allowed) v
$$;

create function eazn_private.respond_to_workspace_invite(p_id uuid,p_accept boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); actor_email text; org uuid; issuer uuid; inv eazn_private.approval_invitations%rowtype;
 label text; actual_role text;
begin
 if p_id is null or p_accept is null then return jsonb_build_object('error','Invalid invitation.');end if;
 select lower(u.email) into actor_email from auth.users u where u.id=actor and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=now());
 if actor_email is null then return jsonb_build_object('error','Sign in with the verified email that was invited.');end if;
 -- Share the revocation lock with the owner action, before acquiring workspace locks.
 perform pg_advisory_xact_lock(hashtextextended('eazn:access-email:'||actor_email,0));
 if exists(select 1 from eazn_private.workspace_blocked b where b.email=actor_email) then
   return jsonb_build_object('error','This email is not approved for EazN.');end if;
 select i.organization_id into org from eazn_private.approval_invitations i where i.id=p_id and i.email=actor_email;
 if org is null then return jsonb_build_object('error','This invitation is no longer available.');end if;
 perform pg_advisory_xact_lock(hashtextextended('eazn:members:'||org::text,0));
 select * into inv from eazn_private.approval_invitations i where i.id=p_id and i.email=actor_email and i.expires_at>now() for update;
 select o.name into label from public.eazn_approval_organizations o where o.id=org and o.archived_at is null;
 if inv.id is null or label is null then return jsonb_build_object('error','This invitation is no longer available.');end if;
 select s.invited_by into issuer from eazn_private.sponsored_approval_invites s where s.invite_id=p_id;
 if issuer is null then
   if not eazn_private.workspace_allowed(actor) then return jsonb_build_object('error','This older invitation needs separate EazN approval.');end if;
   return public.eazn_manage_approval_members(actor,case when p_accept then 'accept' else 'decline' end,jsonb_build_object('id',p_id));
 end if;
 if not eazn_private.can_sponsor_invite(issuer,org) then
   return jsonb_build_object('error','The invitation is no longer authorized. Ask the company for a new invite.');end if;
 if p_accept then
   if not exists(select 1 from public.eazn_approval_members m where m.organization_id=org and m.user_id=actor and m.archived_at is null)
      and (select count(*) from public.eazn_approval_members m where m.organization_id=org and m.archived_at is null)>=250
     then return jsonb_build_object('error','This workspace has reached its member limit.');end if;
   insert into public.eazn_approval_members(organization_id,user_id,role) values(org,actor,inv.role)
     on conflict(organization_id,user_id) do nothing;
   select m.role into actual_role from public.eazn_approval_members m where m.organization_id=org and m.user_id=actor and m.archived_at is null;
   if actual_role is null then return jsonb_build_object('error','Ask your company admin to restore this workspace membership.');end if;
   insert into eazn_private.delegated_workspace_access(organization_id,user_id,granted_email) values(org,actor,actor_email)
     on conflict(organization_id,user_id) do update set granted_email=excluded.granted_email,accepted_at=now();
 end if;
 insert into eazn_private.onboarding_audit(organization_id,workspace_name,action,actor_email,member_email,member_role)
 values(org,label,case when p_accept then 'member_joined' else 'invitation_declined' end,actor_email,actor_email,coalesce(actual_role,inv.role));
 delete from eazn_private.approval_invitations i where i.id=p_id;
 return jsonb_build_object('ok',true);
end $$;
revoke all on function eazn_private.respond_to_workspace_invite(uuid,boolean) from public,anon;
grant execute on function eazn_private.respond_to_workspace_invite(uuid,boolean) to authenticated;
create function public.eazn_respond_to_workspace_invite(p_id uuid,p_accept boolean) returns jsonb
language sql security invoker set search_path='' as $$ select eazn_private.respond_to_workspace_invite(p_id,p_accept) $$;
revoke all on function public.eazn_respond_to_workspace_invite(uuid,boolean) from public,anon;
grant execute on function public.eazn_respond_to_workspace_invite(uuid,boolean) to authenticated;

create function eazn_private.manage_platform_access(p_action text,p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare entries jsonb; address text:=lower(btrim(coalesce(p_email,''))); owner_email text; details jsonb;
begin
 -- Authenticate the EazN owner before taking action or reading any list.
 entries:=eazn_private.manage_company_access('list',null);
 if p_action in ('revoke','unblock','approve','approve_company') then
  if length(address)>254 or address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    raise exception 'Enter a valid email address' using errcode='22023';end if;
  select lower(u.email) into owner_email from auth.users u join eazn_private.workspace_access_settings s on s.owner_id=u.id;
  if address=owner_email then raise exception 'The EazN owner retains access automatically' using errcode='22023';end if;
  perform pg_advisory_xact_lock(hashtextextended('eazn:access-email:'||address,0));
  if p_action='revoke' then
    entries:=eazn_private.manage_company_access('revoke',address);
    insert into eazn_private.workspace_blocked(email) values(address) on conflict(email) do nothing;
  elsif p_action='unblock' then
    delete from eazn_private.workspace_blocked b where b.email=address;
  else
    entries:=eazn_private.manage_company_access(p_action,address);
    delete from eazn_private.workspace_blocked b where b.email=address;
  end if;
 elsif p_action is distinct from 'list' then
  entries:=eazn_private.manage_company_access(p_action,p_email);
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('email',x.email,'blocked',x.blocked,'delegated',not x.blocked) order by x.blocked desc,x.email),'[]'::jsonb) into details
 from (
   select b.email,true as blocked from eazn_private.workspace_blocked b
   union all
   (select d.granted_email as email,false as blocked from eazn_private.delegated_workspace_access d
    join public.eazn_approval_members m using(organization_id,user_id) join public.eazn_approval_organizations o on o.id=d.organization_id
    join auth.users u on u.id=d.user_id and lower(u.email)=d.granted_email
    where m.archived_at is null and o.archived_at is null and u.email_confirmed_at is not null
      and not exists(select 1 from eazn_private.workspace_blocked b where b.email=d.granted_email)
      and not exists(select 1 from jsonb_array_elements(entries) t where t->>'email'=d.granted_email)
    group by d.granted_email order by max(d.accepted_at) desc limit 250)
 ) x;
 return entries||details;
end $$;
revoke all on function eazn_private.manage_platform_access(text,text) from public,anon;
grant execute on function eazn_private.manage_platform_access(text,text) to authenticated;
create or replace function public.eazn_manage_workspace_access(p_action text,p_email text default null) returns jsonb
language sql security invoker set search_path='' as $$ select eazn_private.manage_platform_access(p_action,p_email) $$;
-- Existing private exclusion (if any) is recorded separately by the owner on this deployment.
commit;
