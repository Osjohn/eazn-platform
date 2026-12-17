-- Disposable local database only. Provider outputs are fixtures, not live Gemini.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003');
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
insert into public.eazn_turns(thread_id,prompt)
values('aaaaaaaa-aaaa-4000-8000-000000000003','Do you know my favorite color?');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 if j.payload#>>'{request,task}' not like '%favorite_color%' then raise exception 'missing worker contract'; end if;
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"I don’t have your favorite color saved.","changes":{}}');
end $$;

set local role authenticated;
insert into public.eazn_turns(thread_id,prompt)
values('aaaaaaaa-aaaa-4000-8000-000000000003','Okay it is purple, got it?');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 if j.payload#>>'{history,0,request}' is distinct from 'Do you know my favorite color?'
    or j.payload#>>'{request,message}' is distinct from 'Okay it is purple, got it?' then
   raise exception 'follow-up context missing';
 end if;
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"Got it, your favorite color is purple.","changes":{"favorite_color":"purple","other_key":"ignored"}}');
 if exists(select from public.memories) then raise exception 'saved without confirmation'; end if;
 if not exists(select from public.eazn_turns where reply like '%Favorite color%purple%Nothing has changed yet.%') then raise exception 'missing proposal'; end if;
end $$;

set local role authenticated;
insert into public.eazn_turns(thread_id,prompt)
values('bbbbbbbb-aaaa-4000-8000-000000000003','It’s purple');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 if jsonb_typeof(j.payload->'history') is distinct from 'null' then raise exception 'context crossed threads'; end if;
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"What’s purple?","changes":{}}');
 if exists(select from public.memories) then raise exception 'ambiguous turn saved'; end if;
end $$;

set local role authenticated;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000003','Yes, please');
do $$ begin
 if (select count(*) from public.memories)<>1 or
  not exists(select from public.memories where fact_key='Favorite Color' and fact_value='purple') then raise exception 'confirmation did not save only the permitted detail'; end if;
end $$;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000003','Actually my favorite colour is blue now.');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"Got it, blue.","changes":{"favorite_color":"blue"}}');
 if not exists(select from public.memories where fact_key='Favorite Color' and fact_value='purple') then raise exception 'correction saved too early'; end if;
end $$;
set local role authenticated;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000003','No thanks');
do $$ begin
 if not exists(select from public.memories where fact_key='Favorite Color' and fact_value='purple') then raise exception 'declined correction changed memory'; end if;
end $$;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000003','Please stop keeping my favorite color on file.');
reset role;
do $$ declare j record; begin
 select * into strict j from eazn_worker.claim_turn();
 perform eazn_worker.finish_turn(j.ticket,'{"answer":"","changes":{"favorite_color":null}}');
 if not exists(select from public.memories where fact_key='Favorite Color') then raise exception 'forgot before confirmation'; end if;
end $$;
set local role authenticated;
insert into public.eazn_turns(thread_id,prompt) values('aaaaaaaa-aaaa-4000-8000-000000000003','Yes');
do $$ begin
 if exists(select from public.memories where fact_key='Favorite Color') then raise exception 'forget not applied'; end if;
 if not exists(select from public.eazn_turns where prompt='Okay it is purple, got it?') then raise exception 'old transcript changed'; end if;
end $$;
rollback;
