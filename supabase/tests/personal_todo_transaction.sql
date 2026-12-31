-- Fictional rollback-only My To-Do access and preservation assertions.
begin;
insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,aud,role) values
 ('5cfc6a02-6118-470f-8a01-515151515101','todo-one@eazn-fixture.invalid',now(),now(),now(),'authenticated','authenticated'),
 ('5cfc6a02-6118-470f-8a01-515151515102','todo-two@eazn-fixture.invalid',now(),now(),now(),'authenticated','authenticated');
insert into eazn_private.workspace_approved(email,company_admin) values ('todo-one@eazn-fixture.invalid',false),('todo-two@eazn-fixture.invalid',false);
set local role authenticated;
do $$
declare u text:='5cfc6a02-6118-470f-8a01-515151515101';v text:='5cfc6a02-6118-470f-8a01-515151515102';n integer;
begin
 perform set_config('request.jwt.claim.sub',u,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 insert into public.eazn_tasks(id,title,source_type,source_ref,mail_bookmark) values
 ('5cfc6a02-6118-470f-8a01-515151515121','Manual task','manual',null,null),
 ('5cfc6a02-6118-470f-8a01-515151515122','Reply to Gmail','gmail','fictionalGmail',repeat('A',48)),
 ('5cfc6a02-6118-470f-8a01-515151515123','Reply to Outlook','outlook','fictional+/==',repeat('B',48));
 select count(*) into n from public.eazn_tasks where id::text like '5cfc6a02-6118-470f-8a01-51515151512%';if n<>3 then raise exception 'tasks unavailable';end if;
 update public.eazn_tasks set done=true where id='5cfc6a02-6118-470f-8a01-515151515122';
 if not exists(select 1 from public.eazn_tasks where id='5cfc6a02-6118-470f-8a01-515151515122' and done and mail_bookmark=repeat('A',48)) then raise exception 'status or bookmark lost';end if;
 perform set_config('request.jwt.claim.sub',v,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',v,'role','authenticated')::text,true);
 if exists(select 1 from public.eazn_tasks where id::text like '5cfc6a02-6118-470f-8a01-51515151512%') then raise exception 'cross account leak';end if;
 update public.eazn_tasks set done=false where id='5cfc6a02-6118-470f-8a01-515151515122';get diagnostics n=row_count;if n<>0 then raise exception 'cross account edit';end if;
end$$;
reset role;
select 'My To-Do manual and both mail tasks, status, and user isolation passed' as result;
rollback;
