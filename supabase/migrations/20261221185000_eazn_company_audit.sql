begin;
alter table eazn_private.workspace_approved add column company_admin boolean not null default false;

create table eazn_private.onboarding_audit (
 id bigint generated always as identity primary key,
 event_at timestamptz not null default clock_timestamp(),
 organization_id uuid not null,
 workspace_name text not null,
 action text not null check (action in ('workspace_created','invited','invitation_updated','invitation_cancelled','invitation_declined','member_joined','role_changed','member_removed')),
 actor_email text not null,
 member_email text,
 previous_role text,
 member_role text
);
alter table eazn_private.onboarding_audit enable row level security;
revoke all on eazn_private.onboarding_audit from public, anon, authenticated, service_role;
create index onboarding_audit_org_id on eazn_private.onboarding_audit(organization_id,id desc);

create function eazn_private.manage_company_access(p_action text,p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare entries jsonb; address text:=lower(btrim(coalesce(p_email,'')));
begin
 if p_action in ('approve_company','company_on','company_off') then
   entries:=eazn_private.manage_workspace_access(case when p_action='approve_company' then 'approve' else 'list' end,p_email);
   if exists(select 1 from jsonb_array_elements(entries) e where e->>'email'=address and (e->>'owner')::boolean)
     then raise exception 'The EazN owner already has this permission' using errcode='22023';end if;
   update eazn_private.workspace_approved set company_admin=p_action<>'company_off' where email=address;
   if not found then raise exception 'Approve this email for EazN first' using errcode='22023';end if;
 else
   entries:=eazn_private.manage_workspace_access(p_action,p_email);
 end if;
 return coalesce((select jsonb_agg(e.value || jsonb_build_object('company_admin',coalesce(a.company_admin,false)) order by e.ord)
 from jsonb_array_elements(entries) with ordinality e(value,ord)
 left join eazn_private.workspace_approved a on a.email=e.value->>'email'),'[]'::jsonb);
end $$;
revoke all on function eazn_private.manage_company_access(text,text) from public,anon;
grant execute on function eazn_private.manage_company_access(text,text) to authenticated;
create or replace function public.eazn_manage_workspace_access(p_action text,p_email text default null) returns jsonb
language sql security invoker set search_path='' as $$ select eazn_private.manage_company_access(p_action,p_email) $$;

-- The edge function calls this with the validated session identity. Keep it service-only.
create or replace function public.eazn_manage_approval_members(p_actor uuid,p_cmd text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare creator boolean; actor_address text; org uuid; item_id uuid; workspace text; result jsonb;
 action_name text; member_address text; prior_role text; next_role text;
 already_member boolean:=false; already_workspace boolean:=false; invite_exists boolean:=false;
begin
 if not eazn_private.workspace_allowed(p_actor) then
   return jsonb_build_object('error','This email is not approved for EazN.');
 end if;
 select lower(u.email) into actor_address from auth.users u where u.id=p_actor and u.email_confirmed_at is not null;
 if actor_address is null then return jsonb_build_object('error','Use a confirmed EazN account.');end if;
 if p_cmd in ('list','create') then
   select exists(select 1 from eazn_private.workspace_access_settings s where s.owner_id=p_actor)
     or exists(select 1 from eazn_private.workspace_approved a where a.email=actor_address and a.company_admin)
     into creator;
   if p_cmd='list' then
     result:=eazn_private.manage_approval_members(p_actor,p_cmd,p_data);
     if result ? 'error' then return result; end if;
     return result||jsonb_build_object('can_create_workspace',creator,
       'workspaces',coalesce((select jsonb_agg(w.value order by w.ord)
         from jsonb_array_elements(result->'workspaces') with ordinality w(value,ord)
         join public.eazn_approval_organizations o on o.id=(w.value->>'id')::uuid
         where o.archived_at is null),'[]'::jsonb),
       'invites',coalesce((select jsonb_agg(i.value order by i.ord)
         from jsonb_array_elements(result->'invites') with ordinality i(value,ord)
         join eazn_private.approval_invitations v on v.id=(i.value->>'id')::uuid
         join public.eazn_approval_organizations o on o.id=v.organization_id
         where o.archived_at is null),'[]'::jsonb));
   end if;
   if not creator then return jsonb_build_object('error','Only a designated company admin can create a workspace.');end if;
   org:=(p_data->>'id')::uuid;
   perform pg_advisory_xact_lock(hashtextextended('eazn:create:'||p_actor::text,0));
   select exists(select 1 from public.eazn_approval_organizations o where o.id=org) into already_workspace;
 elsif p_cmd in ('accept','decline') then
   item_id:=(p_data->>'id')::uuid;
   select i.organization_id,i.email,i.role into org,member_address,next_role from eazn_private.approval_invitations i
      where i.id=item_id and i.email=actor_address and i.expires_at>now() for update;
   if org is not null then
     if not exists(select 1 from public.eazn_approval_organizations o where o.id=org and o.archived_at is null) then
       return jsonb_build_object('error','This invitation is no longer available.');
     end if;
     select exists(select 1 from public.eazn_approval_members m where m.organization_id=org and m.user_id=p_actor) into already_member;
   end if;
 else
   org:=(p_data->>'org')::uuid;
   if not exists(select 1 from eazn_private.approval_admins a join public.eazn_approval_organizations o on o.id=a.organization_id
     where a.organization_id=org and a.user_id=p_actor and o.archived_at is null) then
     return jsonb_build_object('error','Only this workspace’s admin can manage its members.');
   end if;
   perform pg_advisory_xact_lock(hashtextextended('eazn:members:'||org::text,0));
   if p_cmd='invite' then
     member_address:=lower(btrim(p_data->>'email')); next_role:=p_data->>'role';
     select i.role into prior_role from eazn_private.approval_invitations i where i.organization_id=org and i.email=member_address and i.expires_at>now();
     invite_exists:=found;
   elsif p_cmd='cancel_invite' then
     select i.email,i.role into member_address,prior_role from eazn_private.approval_invitations i
       where i.organization_id=org and i.id=(p_data->>'id')::uuid for update;
     invite_exists:=found;
   elsif p_cmd in ('role','remove') then
     select lower(u.email),m.role into member_address,prior_role from public.eazn_approval_members m join auth.users u on u.id=m.user_id
     where m.organization_id=org and m.user_id=(p_data->>'id')::uuid for update of m;
     if p_cmd='role' then next_role:=p_data->>'role';end if;
   end if;
 end if;

 result:=eazn_private.manage_approval_members(p_actor,p_cmd,p_data);
 if result->>'ok' is distinct from 'true' then return result;end if;
 action_name:=case
  when p_cmd='create' and not already_workspace then 'workspace_created'
  when p_cmd='invite' and invite_exists then 'invitation_updated'
  when p_cmd='invite' then 'invited'
  when p_cmd='cancel_invite' and invite_exists then 'invitation_cancelled'
  when p_cmd='decline' and org is not null then 'invitation_declined'
  when p_cmd='accept' and not already_member and exists(select 1 from public.eazn_approval_members m
    where m.organization_id=org and m.user_id=p_actor and m.archived_at is null) then 'member_joined'
  when p_cmd='role' and prior_role is distinct from next_role then 'role_changed'
  when p_cmd='remove' then 'member_removed'
 end;
 if action_name is not null then
   select o.name into workspace from public.eazn_approval_organizations o where o.id=org;
   insert into eazn_private.onboarding_audit(organization_id,workspace_name,action,actor_email,member_email,previous_role,member_role)
   values(org,workspace,action_name,actor_address,member_address,prior_role,next_role);
 end if;
 return result;
end $$;
revoke all on function public.eazn_manage_approval_members(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.eazn_manage_approval_members(uuid,text,jsonb) to service_role;

create function eazn_private.read_onboarding_audit(p_org uuid,p_before bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor uuid:=auth.uid(); data jsonb;
begin
 if not eazn_private.workspace_allowed(actor) then raise exception 'Access denied' using errcode='42501';end if;
 if p_org is null then
   if not exists(select 1 from eazn_private.workspace_access_settings s where s.owner_id=actor)
     then raise exception 'EazN owner access is required' using errcode='42501';end if;
 else
   if not exists(select 1 from eazn_private.approval_admins a join public.eazn_approval_organizations o on o.id=a.organization_id
     where a.user_id=actor and a.organization_id=p_org and o.archived_at is null)
     then raise exception 'Workspace admin access is required' using errcode='42501';end if;
 end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.seq desc),'[]'::jsonb) into data from (
   select id as seq,id::text as id,event_at,workspace_name,action,actor_email,member_email,previous_role,member_role
   from eazn_private.onboarding_audit a where (p_org is null or a.organization_id=p_org)
     and (p_before is null or a.id<p_before) order by a.id desc limit 50
 ) x;
 return data;
end $$;
revoke all on function eazn_private.read_onboarding_audit(uuid,bigint) from public,anon;
grant execute on function eazn_private.read_onboarding_audit(uuid,bigint) to authenticated;
create function public.eazn_read_onboarding_audit(p_org uuid default null,p_before bigint default null) returns jsonb
language sql stable security invoker set search_path='' as $$ select eazn_private.read_onboarding_audit(p_org,p_before) $$;
revoke all on function public.eazn_read_onboarding_audit(uuid,bigint) from public,anon;
grant execute on function public.eazn_read_onboarding_audit(uuid,bigint) to authenticated;
commit;
