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
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000001','Sam here. I teach for a living. Keep things simple.');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 if j.payload#>>'{request,message}' not like 'Sam here%' then raise exception 'request'; end if;
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"Hi Sam","changes":{"name":"Sam","profession":"Teacher","style":"Simple","email":"unsafe"}}');
 if exists(select from public.memories) or exists(select from public.profiles) then raise exception 'premature write'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000001','yes');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"OK","changes":{}}');
 if exists(select from public.memories) then raise exception 'wrong account approved'; end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000001','Sure!');
do $$ begin
 if (select count(*) from public.memories)<>2 or not exists(select from public.profiles where display_name='Sam') then raise exception 'missing approval'; end if;
end $$;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000001','Please stop keeping my occupation on file');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"OK","changes":{"profession":null}}');
end $$;
set local role authenticated;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000001','yes please');
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000001','How do you know me?');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 if j.payload::text like '%Teacher%' or j.payload#>>'{preferences,Communication Style}' is distinct from 'Simple' then raise exception 'forget failed'; end if;
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"OK","changes":{"name":"Pat"}}');
end $$;
set local role authenticated;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000001','No thanks');
do $$ begin
 if not exists(select from public.profiles where display_name='Sam') or exists(select from public.eazn_turns where reply is null) then raise exception 'decline failed'; end if;
end $$;
rollback;
