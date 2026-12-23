begin;
-- Keep the original member flow; expand its list and capacity for bulk onboarding.
CREATE OR REPLACE FUNCTION eazn_private.manage_approval_members(actor uuid, cmd text, data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    where v.email=own_email and v.expires_at>now() order by v.expires_at limit 250)i),'[]'::jsonb));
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
   join auth.users u on u.id=m.user_id where m.organization_id=org order by u.email limit 250)m),'[]'::jsonb),
   'invites',coalesce((select jsonb_agg(to_jsonb(v)) from (
   select id,email,role,expires_at from eazn_private.approval_invitations where organization_id=org and expires_at>now()
   order by expires_at limit 250)v),'[]'::jsonb));
 end if;
 requested_role:=data->>'role';
 if cmd='invite' then
  recipient:=lower(btrim(data->>'email'));
  if recipient is null or length(recipient)>254 or recipient!~'^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or recipient=own_email
     or requested_role is null or requested_role not in ('requester','reviewer') then return jsonb_build_object('error','Enter a teammate’s EazN email and role.');end if;
  if exists(select 1 from public.eazn_approval_members m join auth.users u on u.id=m.user_id where m.organization_id=org and lower(u.email)=recipient)
  then return jsonb_build_object('error','This teammate is already a member. Change their role in Members.');end if;
  delete from eazn_private.approval_invitations where organization_id=org and expires_at<=now();
  if (select count(*) from eazn_private.approval_invitations where organization_id=org and expires_at>now())>=250
     or (select count(*) from public.eazn_approval_members where organization_id=org and archived_at is null)>=250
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
$function$;

-- Takes a verified actor from the existing authenticated Edge Function only.
create function public.eazn_bulk_approval_invite(p_actor uuid,p_org uuid,p_rows jsonb,p_notify boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor_email text; workspace text; total integer; actual integer; n_pending integer; n_active integer;
 item record; claim jsonb; saved integer:=0; existing integer:=0; pending integer:=0; duplicate integer:=0; own integer:=0;
 delivery jsonb:='[]'::jsonb;
begin
 if not eazn_private.workspace_allowed(p_actor) then
   return jsonb_build_object('error','Workspace access is required.');
 end if;
 select lower(u.email) into actor_email from auth.users u where u.id=p_actor and u.email_confirmed_at is not null;
 select o.name into workspace from public.eazn_approval_organizations o
 join eazn_private.approval_admins a on a.organization_id=o.id
 where o.id=p_org and o.archived_at is null and a.user_id=p_actor;
 if actor_email is null or workspace is null then
   return jsonb_build_object('error','Only this workspace’s admin can invite members.');
 end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then return jsonb_build_object('error','Enter 1–100 valid employee emails.');end if;
 total:=jsonb_array_length(p_rows);
 if total not between 1 and 100 or exists(
   select 1 from jsonb_array_elements(p_rows) j
    where jsonb_typeof(j) is distinct from 'object'
     or jsonb_typeof(j->'email') is distinct from 'string'
     or length(btrim(j->>'email'))>254
     or btrim(j->>'email') !~ '^[^[:space:]<>,@]+@[^[:space:]<>,@]+[.][^[:space:]<>,@]+$'
     or coalesce(j->>'role','') not in ('requester','reviewer')
 ) then return jsonb_build_object('error','Enter 1–100 valid employee emails and roles.');end if;
 if exists(select 1 from jsonb_array_elements(p_rows) j group by lower(btrim(j->>'email')) having count(distinct j->>'role')>1)
 then return jsonb_build_object('error','An email cannot have two roles in the same batch.');end if;
 perform pg_advisory_xact_lock(hashtextextended('eazn:members:'||p_org::text,0));
 -- Serialize against accepting or declining a pending invitation in the same workspace.
 perform 1 from eazn_private.approval_invitations i where i.organization_id=p_org for update;
 if not exists(select 1 from eazn_private.approval_admins a join public.eazn_approval_organizations o on o.id=a.organization_id
   where o.id=p_org and o.archived_at is null and a.user_id=p_actor) then
   return jsonb_build_object('error','Only this workspace’s admin can invite members.');
 end if;
 select count(*) into n_pending from eazn_private.approval_invitations i where i.organization_id=p_org and i.expires_at>now();
 select count(*) into n_active from public.eazn_approval_members m where m.organization_id=p_org and m.archived_at is null;
 select count(*) into actual from (
   select distinct lower(btrim(j->>'email')) as email from jsonb_array_elements(p_rows) j
 ) x where x.email<>actor_email
 and not exists(select 1 from public.eazn_approval_members m join auth.users u on u.id=m.user_id
   where m.organization_id=p_org and lower(u.email)=x.email)
 and not exists(select 1 from eazn_private.approval_invitations i where i.organization_id=p_org and i.email=x.email and i.expires_at>now());
 if actual>0 and n_active+n_pending+actual>250 then
   return jsonb_build_object('error','This batch would exceed the workspace limit of 250 members and pending invitations. Review the member list and try a smaller batch.');
 end if;
 for item in select lower(btrim(j.value->>'email')) email,min(j.value->>'role') role,count(*) copies
   from jsonb_array_elements(p_rows) with ordinality j(value,ord) group by 1 order by min(j.ord)
 loop
   duplicate:=duplicate+item.copies-1;
   if item.email=actor_email then own:=own+1;continue;end if;
   if exists(select 1 from public.eazn_approval_members m join auth.users u on u.id=m.user_id
     where m.organization_id=p_org and lower(u.email)=item.email) then
     existing:=existing+1;continue;
   end if;
   if exists(select 1 from eazn_private.approval_invitations i where i.organization_id=p_org and i.email=item.email and i.expires_at>now()) then
     pending:=pending+1;continue;
   end if;
   -- Reissue an expired row with a fresh identity, never change a pending role.
   insert into eazn_private.approval_invitations(organization_id,email,role) values(p_org,item.email,item.role)
   on conflict(organization_id,email) do update set id=excluded.id,role=excluded.role,expires_at=excluded.expires_at;
   insert into eazn_private.onboarding_audit(organization_id,workspace_name,action,actor_email,member_email,member_role)
     values(p_org,workspace,'invited',actor_email,item.email,item.role);
   saved:=saved+1;
   if p_notify is true then
     claim:=eazn_private.claim_approval_email(p_actor,p_org,item.email,item.role);
     if claim->>'newly_created'='true' then delivery:=delivery||jsonb_build_array(claim);end if;
   end if;
 end loop;
 return jsonb_build_object('ok',true,'saved',saved,'existing',existing,'pending',pending,'duplicate',duplicate,'self',own,'delivery',delivery);
end $$;
revoke all on function public.eazn_bulk_approval_invite(uuid,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.eazn_bulk_approval_invite(uuid,uuid,jsonb,boolean) to service_role;
commit;
