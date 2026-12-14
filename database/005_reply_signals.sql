-- Requires the Supabase Realtime publication. Never publish chat content.
create table public.eazn_reply_signals (
 user_id uuid primary key references auth.users(id) on delete cascade,
 ready_at timestamptz not null default clock_timestamp()
);
alter table public.eazn_reply_signals enable row level security;
revoke all on public.eazn_reply_signals from public,anon,authenticated,eazn_memory;
grant select on public.eazn_reply_signals to authenticated;
create policy read_own_signal on public.eazn_reply_signals for select to authenticated using (user_id=(select auth.uid()));
alter publication supabase_realtime add table public.eazn_reply_signals;
CREATE OR REPLACE FUNCTION eazn_worker.signal_ready()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 insert into public.eazn_reply_signals(user_id) values(new.user_id)
 on conflict(user_id) do update set ready_at=clock_timestamp();
 return null;
exception when others then
 raise warning 'EazN notification unavailable %',sqlstate;
 return null;
end $function$
;
revoke all on function eazn_worker.signal_ready() from public,anon,authenticated,eazn_memory;
CREATE TRIGGER eazn_reply_ready AFTER UPDATE OF reply ON public.eazn_turns FOR EACH ROW WHEN (((old.reply IS NULL) AND (new.reply IS NOT NULL))) EXECUTE FUNCTION eazn_worker.signal_ready();
