begin;
-- Sandbox template: replace owner@example.invalid with your verified sandbox owner. No production pilot account seeds are included.
create schema if not exists eazn_private;
revoke all on schema eazn_private from public;
grant usage on schema eazn_private to authenticated, service_role;

create table eazn_private.workspace_access_settings (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null references auth.users(id),
  enforced boolean not null default false
);
insert into eazn_private.workspace_access_settings(owner_id)
select id from auth.users where lower(email)='owner@example.invalid' and email_confirmed_at is not null;
do $$ begin
  if not exists(select 1 from eazn_private.workspace_access_settings) then
    raise exception 'Verified workspace owner was not found; no access changes applied';
  end if;
end $$;

create table eazn_private.workspace_approved (
  email text primary key,
  added_at timestamptz not null default now()
);
insert into eazn_private.workspace_approved(email)
select distinct lower(u.email) from auth.users u
where u.email is not null and (
  lower(u.email) = 'owner@example.invalid'
  or exists(select 1 from public.eazn_approval_members m join public.eazn_approval_organizations o on o.id=m.organization_id
    where m.user_id=u.id and m.archived_at is null and o.archived_at is null)
);
alter table eazn_private.workspace_access_settings enable row level security;
alter table eazn_private.workspace_approved enable row level security;

create function eazn_private.workspace_allowed(p_user uuid) returns boolean language sql stable security definer set search_path=''
as $$
 select coalesce((
  select p_user is not null and (
    not s.enforced or exists (
      select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
      and (u.id=s.owner_id or exists(select 1 from eazn_private.workspace_approved a where a.email=lower(u.email)))
    )
  )
  from eazn_private.workspace_access_settings s
 ),false)
$$;
revoke all on function eazn_private.workspace_allowed(uuid) from public, anon, authenticated, service_role;

create function eazn_private.own_workspace_allowed() returns boolean language sql stable security definer set search_path=''
as $$ select eazn_private.workspace_allowed(auth.uid()) $$;
revoke all on function eazn_private.own_workspace_allowed() from public, anon;
grant execute on function eazn_private.own_workspace_allowed() to authenticated;

create function eazn_private.workspace_status() returns jsonb language sql stable security definer set search_path=''
as $$
 select jsonb_build_object('allowed',eazn_private.workspace_allowed(auth.uid()),'admin',coalesce(s.owner_id=auth.uid(),false),'restricted',s.enforced)
 from eazn_private.workspace_access_settings s
$$;
revoke all on function eazn_private.workspace_status() from public, anon;
grant execute on function eazn_private.workspace_status() to authenticated;
create function public.eazn_workspace_status() returns jsonb language sql stable security invoker set search_path=''
as $$ select eazn_private.workspace_status() $$;
revoke all on function public.eazn_workspace_status() from public, anon;
grant execute on function public.eazn_workspace_status() to authenticated;

create function eazn_private.manage_workspace_access(p_action text,p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  a text := lower(trim(coalesce(p_email,'')));
  owner_user uuid;
begin
  select owner_id into owner_user from eazn_private.workspace_access_settings;
  if owner_user is null or owner_user is distinct from auth.uid() or not eazn_private.workspace_allowed(owner_user) then
    raise exception 'Workspace owner access is required' using errcode='42501';
  end if;
  if p_action in ('approve','revoke') then
    if length(a)>254 or a !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
      raise exception 'Enter a valid email address' using errcode='22023';
    end if;
    if exists(select 1 from auth.users u where u.id=owner_user and lower(u.email)=a) then
      raise exception 'The owner retains access automatically' using errcode='22023';
    end if;
    if p_action='approve' then
      insert into eazn_private.workspace_approved(email) values(a) on conflict(email) do nothing;
    else
      delete from eazn_private.workspace_approved where email=a;
    end if;
  elsif p_action is distinct from 'list' then
    raise exception 'Unsupported access action' using errcode='22023';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('email',w.email,'owner',w.owner) order by w.owner desc,w.email)
     from (select a.email,false as owner from eazn_private.workspace_approved a
       where not exists(select 1 from auth.users u where u.id=owner_user and lower(u.email)=a.email)
       union all select lower(u.email),true from auth.users u where u.id=owner_user and u.email is not null) w),'[]'::jsonb);
end
$$;
revoke all on function eazn_private.manage_workspace_access(text,text) from public, anon;
grant execute on function eazn_private.manage_workspace_access(text,text) to authenticated;
create function public.eazn_manage_workspace_access(p_action text,p_email text default null) returns jsonb
language sql security invoker set search_path='' as $$ select eazn_private.manage_workspace_access(p_action,p_email) $$;
revoke all on function public.eazn_manage_workspace_access(text,text) from public, anon;
grant execute on function public.eazn_manage_workspace_access(text,text) to authenticated;

create function eazn_private.workspace_allowed_for_service(p_user uuid) returns boolean language sql stable security definer set search_path=''
as $$ select eazn_private.workspace_allowed(p_user) $$;
revoke all on function eazn_private.workspace_allowed_for_service(uuid) from public, anon, authenticated;
grant execute on function eazn_private.workspace_allowed_for_service(uuid) to service_role;
create function public.eazn_workspace_allowed_for_service(p_user uuid) returns boolean language sql stable security invoker set search_path=''
as $$ select eazn_private.workspace_allowed_for_service(p_user) $$;
revoke all on function public.eazn_workspace_allowed_for_service(uuid) from public, anon, authenticated;
grant execute on function public.eazn_workspace_allowed_for_service(uuid) to service_role;

-- Restrictive policies AND this access decision with existing ownership policies.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname='public' and rowsecurity
    and (tablename like 'eazn\_%' or tablename in ('profiles','chat_history','memories'))
  loop
    execute format('create policy eazn_workspace_approved on public.%I as restrictive for all to authenticated using ((select eazn_private.own_workspace_allowed())) with check ((select eazn_private.own_workspace_allowed()))',t.tablename);
  end loop;
end $$;
commit;
