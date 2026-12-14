-- Only run against a disposable, empty test project. The transaction always rolls back.
begin;
do $$ begin
  if exists (select 1 from public.eazn_turns) then raise exception 'Expected an empty sandbox'; end if;
  if has_table_privilege('eazn_memory','public.profiles','select')
     or has_table_privilege('eazn_memory','public.memories','select')
     or has_table_privilege('eazn_memory','public.eazn_turns','select')
     or has_function_privilege('authenticated','eazn_worker.claim_turn()','execute')
     or has_schema_privilege('anon','eazn_worker','usage')
     then raise exception 'Excessive access'; end if;
end $$;
insert into auth.users(id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
insert into public.memories(fact_key,fact_value) values ('style','brief');
insert into public.profiles(display_name) values ('Sample A');
insert into public.eazn_turns(thread_id,prompt) values ('aaaaaaaa-aaaa-4000-8000-000000000001','first');
do $$ begin
  insert into public.eazn_turns(thread_id,prompt) values (gen_random_uuid(),'duplicate');
  raise exception 'Second pending message accepted';
exception when unique_violation then null; end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
do $$ begin
  if exists(select id from public.eazn_turns) or exists(select from public.memories)
    or exists(select from public.profiles) then raise exception 'Cross-account read'; end if;
  delete from public.memories;
  if found then raise exception 'Cross-account deletion'; end if;
end $$;
insert into public.memories(fact_key,fact_value) values ('style','detailed');
insert into public.eazn_turns(thread_id,prompt) values ('aaaaaaaa-aaaa-4000-8000-000000000001','second');
reset role;
set local role eazn_memory;
do $$ declare job record; begin
  for i in 1..2 loop
    select * into strict job from eazn_worker.claim_turn();
    if job.payload#>>'{preferences,style}' is distinct from
      (case when i=1 then 'brief' else 'detailed' end)
      or job.payload->>'history' is not null then raise exception 'Context mismatch'; end if;
    if eazn_worker.finish_turn(job.ticket,' ') then raise exception 'Empty reply'; end if;
    if not eazn_worker.finish_turn(job.ticket,'answer') then raise exception 'Failed save'; end if;
    if eazn_worker.finish_turn(job.ticket,'again') then raise exception 'Replay'; end if;
  end loop;
  if exists(select from eazn_worker.claim_turn()) then raise exception 'Queue not drained'; end if;
end $$;
reset role;
set local role authenticated;
insert into public.eazn_turns(thread_id,prompt) values (gen_random_uuid(),'new conversation');
reset role;
set local role eazn_memory;
do $$ declare job record; begin
  select * into strict job from eazn_worker.claim_turn();
  if job.payload#>>'{preferences,style}' is distinct from 'detailed'
     or job.payload->>'history' is not null then raise exception 'New thread isolation'; end if;
end $$;
rollback;
