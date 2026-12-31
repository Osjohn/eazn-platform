-- Rollback-only synthetic end-to-end permission and workflow checks.
begin;
insert into auth.users(id,email,email_confirmed_at,created_at,updated_at,aud,role) values
 ('5cfc6a01-6118-470f-8a01-515151515101','team-lead@eazn-fixture.invalid',now(),now(),now(),'authenticated','authenticated'),
 ('5cfc6a01-6118-470f-8a01-515151515102','team-va@eazn-fixture.invalid',now(),now(),now(),'authenticated','authenticated'),
 ('5cfc6a01-6118-470f-8a01-515151515103','team-other@eazn-fixture.invalid',now(),now(),now(),'authenticated','authenticated'),
 ('5cfc6a01-6118-470f-8a01-515151515104','team-stranger@eazn-fixture.invalid',now(),now(),now(),'authenticated','authenticated');
insert into eazn_private.workspace_approved(email,company_admin) values
 ('team-lead@eazn-fixture.invalid',true),('team-va@eazn-fixture.invalid',false),('team-other@eazn-fixture.invalid',false),('team-stranger@eazn-fixture.invalid',false);
insert into public.eazn_approval_organizations(id,name) values
 ('5cfc6a01-6118-470f-8a01-515151515111','Fixture team'),('5cfc6a01-6118-470f-8a01-515151515112','Unrelated fixture team');
insert into eazn_private.approval_admins(organization_id,user_id) values ('5cfc6a01-6118-470f-8a01-515151515111','5cfc6a01-6118-470f-8a01-515151515101');
insert into public.eazn_approval_members(organization_id,user_id,role) values
 ('5cfc6a01-6118-470f-8a01-515151515111','5cfc6a01-6118-470f-8a01-515151515101','reviewer'),
 ('5cfc6a01-6118-470f-8a01-515151515111','5cfc6a01-6118-470f-8a01-515151515102','requester'),
 ('5cfc6a01-6118-470f-8a01-515151515111','5cfc6a01-6118-470f-8a01-515151515103','reviewer'),
 ('5cfc6a01-6118-470f-8a01-515151515112','5cfc6a01-6118-470f-8a01-515151515104','reviewer');
do $$begin
 if has_table_privilege('authenticated','eazn_private.team_tasks','SELECT') or has_table_privilege('authenticated','eazn_private.team_tasks','UPDATE') or has_table_privilege('anon','eazn_private.team_tasks','SELECT') or has_table_privilege('authenticated','eazn_private.team_task_events','SELECT') or has_function_privilege('anon','public.eazn_team_work(text,jsonb)','execute') then raise exception 'direct grants not restricted';end if;
end$$;
set local role authenticated;
do $$
declare lead text:='5cfc6a01-6118-470f-8a01-515151515101'; va text:='5cfc6a01-6118-470f-8a01-515151515102'; other text:='5cfc6a01-6118-470f-8a01-515151515103'; stranger text:='5cfc6a01-6118-470f-8a01-515151515104';
 org text:='5cfc6a01-6118-470f-8a01-515151515111'; task text:='5cfc6a01-6118-470f-8a01-515151515121'; data jsonb; result jsonb; ctx jsonb;
begin
 perform set_config('request.jwt.claim.sub',lead,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',lead,'role','authenticated')::text,true);
 result:=public.eazn_team_work('workspaces','{}');
 if not coalesce((result->'workspaces'->0->>'can_assign')::boolean,false) then raise exception 'admin workspace missing: %',result;end if;
 data:=jsonb_build_object('org',org,'id',task,'assignee',va,'title','Supplier follow-up','instructions','Check fictional delivery date','due','2027-01-06');
 result:=public.eazn_team_work('create',data||jsonb_build_object('assignee',stranger));if not result?'error' then raise exception 'cross-org assignment allowed';end if;
 result:=public.eazn_team_work('create',data);if result->>'ok' is distinct from 'true' then raise exception 'create failed: %',result;end if;
 result:=public.eazn_team_work('create',data);if result->>'ok' is distinct from 'true' then raise exception 'idempotent create failed';end if;
 ctx:=jsonb_build_object('org',org,'id',task);
 result:=public.eazn_team_work('history',ctx);if jsonb_array_length(result->'events')<>1 then raise exception 'duplicate create event';end if;
 perform set_config('request.jwt.claim.sub',other,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',other,'role','authenticated')::text,true);
 result:=public.eazn_team_work('list',jsonb_build_object('org',org));if jsonb_array_length(result->'tasks')<>0 or jsonb_array_length(result->'members')<>0 then raise exception 'unrelated member leaked data';end if;
 result:=public.eazn_team_work('approve',ctx||'{"revision":1}'::jsonb);if not result?'error' then raise exception 'non-admin reviewer approved';end if;
 perform set_config('request.jwt.claim.sub',stranger,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger,'role','authenticated')::text,true);
 result:=public.eazn_team_work('list',jsonb_build_object('org',org));if not result?'error' then raise exception 'cross-org leak';end if;
 perform set_config('request.jwt.claim.sub',va,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',va,'role','authenticated')::text,true);
 result:=public.eazn_team_work('list',jsonb_build_object('org',org));if jsonb_array_length(result->'tasks')<>1 or not (result->'tasks'->0->>'can_work')::boolean or jsonb_array_length(result->'members')<>0 then raise exception 'VA visibility wrong: %',result;end if;
 result:=public.eazn_team_work('create',data||jsonb_build_object('id','5cfc6a01-6118-470f-8a01-515151515122'));if not result?'error' then raise exception 'requester can assign';end if;
 result:=public.eazn_team_work('history',ctx);if not result?'error' then raise exception 'VA saw admin history';end if;
 result:=public.eazn_team_work('start',ctx||'{"revision":1}'::jsonb);if result->>'ok' is distinct from 'true' then raise exception 'start failed: %',result;end if;
 result:=public.eazn_team_work('wait',ctx||'{"revision":2,"next_check":"2027-01-05","note":"Waiting for supplier"}'::jsonb);if result->>'ok' is distinct from 'true' then raise exception 'waiting failed: %',result;end if;
 result:=public.eazn_team_work('submit',ctx||'{"revision":3,"note":"Proposed reply: please confirm delivery date."}'::jsonb);if result->>'ok' is distinct from 'true' then raise exception 'submit failed: %',result;end if;
 result:=public.eazn_team_work('approve',ctx||'{"revision":4}'::jsonb);if not result?'error' then raise exception 'assignee can self approve';end if;
 perform set_config('request.jwt.claim.sub',lead,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',lead,'role','authenticated')::text,true);
 result:=public.eazn_team_work('approve',ctx||'{"revision":3}'::jsonb);if not result?'error' then raise exception 'stale approval accepted';end if;
 result:=public.eazn_team_work('return',ctx||'{"revision":4,"note":"Ask about installation too."}'::jsonb);if result->>'ok' is distinct from 'true' then raise exception 'return failed: %',result;end if;
 result:=public.eazn_team_work('reassign',ctx||jsonb_build_object('revision',5,'assignee',other));if result->>'ok' is distinct from 'true' then raise exception 'reassignment failed: %',result;end if;
 perform set_config('request.jwt.claim.sub',va,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',va,'role','authenticated')::text,true);
 result:=public.eazn_team_work('list',jsonb_build_object('org',org));if jsonb_array_length(result->'tasks')<>0 then raise exception 'prior assignee retains access';end if;
 result:=public.eazn_team_work('submit',ctx||'{"revision":6,"note":"Stale work"}'::jsonb);if not result?'error' then raise exception 'prior assignee can mutate';end if;
 perform set_config('request.jwt.claim.sub',other,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',other,'role','authenticated')::text,true);
 result:=public.eazn_team_work('list',jsonb_build_object('org',org));if jsonb_array_length(result->'tasks')<>1 or result->'tasks'->0->>'result'<>'' or result->'tasks'->0->>'review_note'<>'' then raise exception 'former work exposed';end if;
 result:=public.eazn_team_work('submit',ctx||'{"revision":6,"note":"New proposed draft"}'::jsonb);if result->>'ok' is distinct from 'true' then raise exception 'second submit failed: %',result;end if;
 perform set_config('request.jwt.claim.sub',lead,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',lead,'role','authenticated')::text,true);
 result:=public.eazn_team_work('approve',ctx||'{"revision":7}'::jsonb);if result->>'ok' is distinct from 'true' then raise exception 'approval failed: %',result;end if;
 result:=public.eazn_team_work('list',jsonb_build_object('org',org));if result->'tasks'->0->>'status'<>'completed' then raise exception 'completion not saved';end if;
 result:=public.eazn_team_work('approve',ctx||'{"revision":7}'::jsonb);if not result?'error' then raise exception 'duplicate approval accepted';end if;
 result:=public.eazn_team_work('history',ctx);if jsonb_array_length(result->'events')<>8 then raise exception 'unexpected audit count: %',result;end if;
 result:=public.eazn_team_work('create',data||jsonb_build_object('id','5cfc6a01-6118-470f-8a01-515151515122'));if result->>'ok' is distinct from 'true' then raise exception 'second task failed: %',result;end if;
 result:=public.eazn_team_work('cancel',jsonb_build_object('org',org,'id','5cfc6a01-6118-470f-8a01-515151515122','revision',1));if result->>'ok' is distinct from 'true' then raise exception 'cancel failed: %',result;end if;
 result:=public.eazn_team_work('create',data||jsonb_build_object('id','5cfc6a01-6118-470f-8a01-515151515123'));if result->>'ok' is distinct from 'true' then raise exception 'third task failed: %',result;end if;
end$$;
reset role;
delete from public.eazn_approval_members where organization_id='5cfc6a01-6118-470f-8a01-515151515111' and user_id='5cfc6a01-6118-470f-8a01-515151515102';
insert into public.eazn_approval_members(organization_id,user_id,role) values ('5cfc6a01-6118-470f-8a01-515151515111','5cfc6a01-6118-470f-8a01-515151515102','requester');
set local role authenticated;
do $$
declare u text:='5cfc6a01-6118-470f-8a01-515151515102'; result jsonb;
begin
 perform set_config('request.jwt.claim.sub',u,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 result:=public.eazn_team_work('list','{"org":"5cfc6a01-6118-470f-8a01-515151515111"}');
 if jsonb_array_length(result->'tasks')<>0 then raise exception 'removed and rejoined member regained old tasks';end if;
end$$;
reset role;
do $$begin
 if not exists(select 1 from eazn_private.team_tasks where id='5cfc6a01-6118-470f-8a01-515151515123' and assignee_id is null and status='revoked') then raise exception 'revocation not persisted';end if;
end$$;
select 'Team Work authorization, workflow, replay, audit and revocation assertions passed' as result;
rollback;
