begin;
create table eazn_private.email_agent_settings (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  changed_at timestamptz not null default now()
);
alter table eazn_private.email_agent_settings enable row level security;
revoke all on eazn_private.email_agent_settings from public, anon, authenticated, service_role;
insert into eazn_private.email_agent_settings(singleton,enabled) values(true,false);
create function eazn_private.email_agent_control(p_enabled boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); selected boolean; changed timestamptz;
begin
 if actor is null or not eazn_private.workspace_allowed(actor) or not exists (
  select 1 from eazn_private.workspace_access_settings where owner_id=actor
 ) then raise exception 'EazN platform owner access required' using errcode='42501'; end if;
 if p_enabled is not null then
  update eazn_private.email_agent_settings set enabled=p_enabled,changed_at=now() where singleton and enabled is distinct from p_enabled;
 end if;
 select enabled,changed_at into selected,changed from eazn_private.email_agent_settings where singleton;
 return jsonb_build_object('enabled',coalesce(selected,false),'updatedAt',changed,'liveEmailReady',false);
end $$;
revoke all on function eazn_private.email_agent_control(boolean) from public, anon, authenticated, service_role;
grant execute on function eazn_private.email_agent_control(boolean) to authenticated;
create function public.eazn_email_agent_control(p_enabled boolean default null)
returns jsonb language sql security invoker set search_path='' as $$
 select eazn_private.email_agent_control(p_enabled)
$$;
revoke all on function public.eazn_email_agent_control(boolean) from public,anon,authenticated,service_role;
grant execute on function public.eazn_email_agent_control(boolean) to authenticated;
create function eazn_private.email_agent_enabled()
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from eazn_private.email_agent_settings where singleton),false)
$$;
revoke all on function eazn_private.email_agent_enabled() from public,anon,authenticated,service_role;
grant execute on function eazn_private.email_agent_enabled() to service_role;
create function public.eazn_email_agent_enabled()
returns boolean language sql stable security invoker set search_path='' as $$
 select eazn_private.email_agent_enabled()
$$;
revoke all on function public.eazn_email_agent_enabled() from public,anon,authenticated,service_role;
grant execute on function public.eazn_email_agent_enabled() to service_role;
commit;
