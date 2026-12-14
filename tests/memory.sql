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
insert into public.eazn_turns(thread_id,prompt) select gen_random_uuid(),x from unnest(array[
'Remember that I am an AI Automation Specialist.', 'Remember that I prefer concise responses.', 'I now prefer shorter responses.', 'Remember timezone: Lagos']) x;
do $$ begin
 if (select count(*) from public.memories)<>3 or not exists(select from public.memories where fact_key='Communication Style' and fact_value='shorter responses.') then raise exception 'save/update'; end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
insert into public.eazn_turns(thread_id,prompt) values(gen_random_uuid(),'What do you remember about me?'),(gen_random_uuid(),'Forget my profession.');
do $$ begin
 if exists(select from public.memories) or exists(select from public.eazn_turns where reply is null or reply like '%Specialist%') then raise exception 'isolation'; end if;
end $$;
insert into public.memories(fact_key,fact_value) values ('Professional background and communication style','combined');
insert into public.eazn_turns(thread_id,prompt) values(gen_random_uuid(),'Forget my profession.');
do $$ begin
 if not exists(select from public.memories where fact_value='combined') then raise exception 'combined'; end if;
end $$;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
insert into public.eazn_turns(thread_id,prompt) values(gen_random_uuid(),'What do you remember about me?');
do $$ begin
 if not exists(select from public.eazn_turns where prompt like 'What%' and reply like '%Specialist%' and reply like '%shorter%') then raise exception 'recall'; end if;
end $$;
insert into public.eazn_turns(thread_id,prompt) values(gen_random_uuid(),'Forget my profession.'),(gen_random_uuid(),'Show my memories');
do $$ begin
 if (select count(*) from public.memories)<>2 or exists(select from public.eazn_turns where reply is null or (prompt='Show my memories' and reply like '%Specialist%')) then raise exception 'forget'; end if;
end $$;
rollback;
