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
org text:='5cfc6a01-6118-470f-8a01-515151515111'; task text:='5cfc6a01-6118-470f-8a01-515151515121'; ctx jsonb; r jsonb;
begin
 ctx:=jsonb_build_object('org',org,'id',task);
 perform set_config('request.jwt.claim.sub',lead,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',lead,'role','authenticated')::text,true);
 r:=public.eazn_team_work('create',ctx||jsonb_build_object('assignee',va,'title','Fictional supplier quote','instructions','Prepare reply','due','2027-01-06'));if r->>'ok' is distinct from 'true' then raise exception 'create failed';end if;
 r:=public.eazn_team_work('clarify_approve',ctx||'{"revision":1,"note":"Not yet waiting"}');if not r?'error' then raise exception 'non-waiting accepted';end if;
 perform set_config('request.jwt.claim.sub',va,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',va,'role','authenticated')::text,true);
 r:=public.eazn_team_work('wait',ctx||'{"revision":1,"next_check":"2027-01-01","note":"May I negotiate the price?"}');if r->>'ok' is distinct from 'true' then raise exception 'wait failed';end if;
 r:=public.eazn_team_work('clarify_approve',ctx||'{"revision":2,"note":"Self approval"}');if not r?'error' then raise exception 'assignee can self approve';end if;
 perform set_config('request.jwt.claim.sub',other,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',other,'role','authenticated')::text,true);
 r:=public.eazn_team_work('clarify_deny',ctx||'{"revision":2,"note":"Unrelated member"}');if not r?'error' then raise exception 'unrelated reviewer replies';end if;
 perform set_config('request.jwt.claim.sub',stranger,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger,'role','authenticated')::text,true);
 r:=public.eazn_team_work('clarify_approve',ctx||'{"revision":2,"note":"Cross organization"}');if not r?'error' then raise exception 'cross organization replies';end if;
 perform set_config('request.jwt.claim.sub',lead,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',lead,'role','authenticated')::text,true);
 r:=public.eazn_team_work('clarify_approve',ctx||'{"revision":1,"note":"Stale"}');if not r?'error' then raise exception 'stale reply accepted';end if;
 r:=public.eazn_team_work('clarify_approve',ctx||'{"revision":2,"note":" "}');if not r?'error' then raise exception 'empty response accepted';end if;
 r:=public.eazn_team_work('clarify_approve',ctx||'{"revision":2,"note":"Yes, up to five percent."}');if r->>'ok' is distinct from 'true' then raise exception 'approve failed: %',r;end if;
 r:=public.eazn_team_work('clarify_deny',ctx||'{"revision":2,"note":"Duplicate"}');if not r?'error' then raise exception 'duplicate reply accepted';end if;
 perform set_config('request.jwt.claim.sub',va,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',va,'role','authenticated')::text,true);
 r:=public.eazn_team_work('list',jsonb_build_object('org',org));if r->'tasks'->0->>'status'<>'in_progress' or r->'tasks'->0->'next_check'<>'null'::jsonb or r->'tasks'->0->'clarification'->>'decision'<>'approved' or r->'tasks'->0->'clarification'->>'note'<>'Yes, up to five percent.' or r->'tasks'->0->'clarification'->>'question'<>'May I negotiate the price?' then raise exception 'approval not visible: %',r;end if;
 r:=public.eazn_team_work('wait',ctx||'{"revision":3,"next_check":"2027-01-02","note":"May I offer a twelve-month discount?"}');if r->>'ok' is distinct from 'true' then raise exception 'second wait failed';end if;
 perform set_config('request.jwt.claim.sub',lead,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',lead,'role','authenticated')::text,true);
 r:=public.eazn_team_work('clarify_deny',ctx||'{"revision":4,"note":"No. Offer one month only."}');if r->>'ok' is distinct from 'true' then raise exception 'deny failed: %',r;end if;
 r:=public.eazn_team_work('history',ctx);if r->'events'->0->'clarification'->>'decision'<>'denied' or r->'events'->2->'clarification'->>'decision'<>'approved' then raise exception 'history missing: %',r;end if;
 perform set_config('request.jwt.claim.sub',va,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',va,'role','authenticated')::text,true);
 r:=public.eazn_team_work('list',jsonb_build_object('org',org));if r->'tasks'->0->'clarification'->>'note'<>'No. Offer one month only.' or r->'tasks'->0->'clarification'->>'decision'<>'denied' or r->'tasks'->0->>'status'<>'in_progress' then raise exception 'denial not displayed';end if;
 r:=public.eazn_team_work('submit',ctx||'{"revision":5,"note":"Prepared corrected reply."}');if r->>'ok' is distinct from 'true' then raise exception 'submit after reply failed';end if;
 r:=public.eazn_team_work('list',jsonb_build_object('org',org));if r->'tasks'->0->'clarification'->>'decision'<>'denied' or r->'tasks'->0->>'result'<>'Prepared corrected reply.' then raise exception 'response lost on submit';end if;
 perform set_config('request.jwt.claim.sub',lead,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',lead,'role','authenticated')::text,true);
 r:=public.eazn_team_work('reassign',ctx||jsonb_build_object('revision',6,'assignee',other));if r->>'ok' is distinct from 'true' then raise exception 'reassign failed';end if;
 perform set_config('request.jwt.claim.sub',other,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',other,'role','authenticated')::text,true);
 r:=public.eazn_team_work('list',jsonb_build_object('org',org));if r->'tasks'->0->'clarification' is distinct from 'null'::jsonb then raise exception 'previous assignee reply leaked';end if;
end$$;
reset role;
select 'Clarification workflow, authorization, revision, audit, and reassignment passed' as result;
rollback;
