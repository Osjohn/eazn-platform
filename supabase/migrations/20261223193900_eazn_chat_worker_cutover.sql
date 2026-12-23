begin;
-- Reversible switch. Existing pg_notify listener receives jobs while disabled.
create or replace function eazn_worker.notify_turn()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from eazn_private.chat_worker_state where singleton and enabled) then
   begin
    perform eazn_private.chat_worker_dispatch(false);
   exception when others then
    -- The minute recovery job can recover pending rows. Do not abort a chat insert.
    null;
   end;
 else
   perform pg_catalog.pg_notify('eazn_turn_ready_v1','{"queued":true}');
 end if;
 return new;
end $$;
revoke all on function eazn_worker.notify_turn() from public,anon,authenticated,service_role;
do $$ begin
 update eazn_private.chat_worker_state set enabled=true
 where singleton and probe_passed_at>now()-interval '30 minutes';
 if not found then raise exception 'Successful synthetic model probe required before enabling chat worker';end if;
end $$;
commit;
