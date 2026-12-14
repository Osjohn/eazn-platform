-- Fresh Supabase sandbox only. Run as the migration owner. No passwords in migrations.
begin;
create role eazn_memory nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls connection limit 5;
create schema eazn_private;
create schema eazn_worker;
revoke all on schema eazn_private, eazn_worker from public, anon, authenticated;
grant usage on schema eazn_worker to eazn_memory;
grant usage, create on schema eazn_private to eazn_memory;
alter role eazn_memory set search_path = eazn_private;

-- Workflow 01 uses isolated session keys, not app identities.
create table eazn_private.conversations (
  id serial primary key, session_id varchar(255) not null, message jsonb not null
);
create index conversations_session_idx on eazn_private.conversations(session_id, id);
alter table eazn_private.conversations enable row level security;
create policy private_login on eazn_private.conversations to eazn_memory using (true) with check (true);
grant select, insert, delete on eazn_private.conversations to eazn_memory;
grant usage on sequence eazn_private.conversations_id_seq to eazn_memory;

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  display_name text, created_at timestamptz not null default now()
);
create table public.memories (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  fact_key text not null, fact_value text not null, created_at timestamptz not null default now(),
  primary key(user_id, fact_key)
);
-- Retained for schema parity. Workflow 02 reads completed turns instead.
create table public.chat_history (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  session_id text not null, message jsonb not null, created_at timestamptz not null default now()
);
create index chat_history_session on public.chat_history(user_id, session_id, id);
create table public.eazn_turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  thread_id uuid not null, prompt text not null check(length(trim(prompt)) between 1 and 4000),
  reply text, created_at timestamptz not null default clock_timestamp(), completed_at timestamptz,
  lease uuid, claimed_at timestamptz, attempts int not null default 0
);
create index eazn_thread on public.eazn_turns(user_id,thread_id,created_at);
create unique index eazn_one_pending on public.eazn_turns(user_id) where reply is null and attempts < 3;

alter table public.profiles enable row level security;
revoke all on public.profiles from public, anon, authenticated;
create policy own_rows on public.profiles to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter table public.memories enable row level security;
revoke all on public.memories from public, anon, authenticated;
create policy own_rows on public.memories to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter table public.chat_history enable row level security;
revoke all on public.chat_history from public, anon, authenticated;
create policy own_rows on public.chat_history to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter table public.eazn_turns enable row level security;
revoke all on public.eazn_turns from public, anon, authenticated;
create policy own_rows on public.eazn_turns to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select,insert,update,delete on public.profiles,public.memories,public.chat_history to authenticated;
grant select(id,thread_id,prompt,reply,created_at,completed_at,attempts,claimed_at),
  insert(thread_id,prompt),delete on public.eazn_turns to authenticated;

CREATE OR REPLACE FUNCTION eazn_worker.claim_turn()
 RETURNS TABLE(ticket uuid, payload jsonb)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
with job as (update public.eazn_turns t set claimed_at=now(),lease=gen_random_uuid(),attempts=t.attempts+1
where t.id=(select x.id from public.eazn_turns x where x.reply is null and x.attempts<3 and (x.claimed_at is null or x.claimed_at<now()-interval '5 minutes') order by x.created_at for update skip locked limit 1)
returning t.*)
select j.lease,jsonb_build_object('display_name',(select left(display_name,80) from public.profiles where user_id=j.user_id),
'preferences',(select jsonb_object_agg(k,v) from (select left(fact_key,60) k,left(fact_value,400) v from public.memories where user_id=j.user_id order by created_at desc limit 12) m),
'history',(select jsonb_agg(jsonb_build_object('request',left(h.prompt,1200),'answer',left(h.reply,1600)) order by h.created_at) from (select prompt,reply,created_at from public.eazn_turns where user_id=j.user_id and thread_id=j.thread_id and reply is not null order by created_at desc limit 8) h),
'request',j.prompt) from job j
$function$;

CREATE OR REPLACE FUNCTION eazn_worker.finish_turn(p_ticket uuid, p_reply text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
with updated as (update public.eazn_turns set reply=p_reply,completed_at=now(),lease=null where lease=p_ticket and reply is null and length(trim(p_reply))>0 returning id) select exists(select 1 from updated)
$function$;

CREATE OR REPLACE FUNCTION eazn_worker.notify_turn()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
perform pg_catalog.pg_notify('eazn_turn_ready_v1','{"queued":true}');
return new;
end $function$;

revoke all on all functions in schema eazn_worker from public, anon, authenticated;
grant execute on function eazn_worker.claim_turn(), eazn_worker.finish_turn(uuid,text) to eazn_memory;
create trigger eazn_turn_ready after insert on public.eazn_turns
  for each row when (new.reply is null) execute function eazn_worker.notify_turn();
commit;
