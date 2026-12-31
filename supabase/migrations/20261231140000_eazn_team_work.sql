-- Phase 1: manually delegated team tasks, not provider mailbox/calendar access.
begin;
create table eazn_private.team_tasks (
 id uuid primary key, organization_id uuid not null,
 creator_id uuid not null, assignee_id uuid,
 title text not null check (length(title) between 1 and 160),
 instructions text not null check (length(instructions) between 1 and 3000),
 due_date date not null check (due_date between date '2000-01-01' and date '2100-12-31'),
 next_check date check (next_check between date '2000-01-01' and date '2100-12-31'),
 status text not null default 'assigned' check (status in ('assigned','in_progress','waiting','review','completed','cancelled','revoked')),
 result text not null default '' check (length(result)<=5000),
 review_note text not null default '' check (length(review_note)<=1000),
 revision integer not null default 1 check (revision>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (assignee_id is null or creator_id<>assignee_id)
);
create index team_tasks_creator on eazn_private.team_tasks(organization_id,creator_id,updated_at desc,id);
create index team_tasks_assignee on eazn_private.team_tasks(organization_id,assignee_id,updated_at desc,id);
create table eazn_private.team_task_events (
 event_id bigint generated always as identity primary key, task_id uuid not null references eazn_private.team_tasks(id) on delete cascade,
 actor_id uuid, action text not null, status text not null, occurred_at timestamptz not null default now()
);
create index team_task_events_task on eazn_private.team_task_events(task_id,event_id desc);
alter table eazn_private.team_tasks enable row level security;
alter table eazn_private.team_task_events enable row level security;
revoke all on eazn_private.team_tasks,eazn_private.team_task_events from public,anon,authenticated,service_role;
revoke all on sequence eazn_private.team_task_events_event_id_seq from public,anon,authenticated,service_role;

create function eazn_private.team_active_member(p_org uuid,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select p_user is not null and eazn_private.workspace_allowed(p_user) and exists(
 select 1 from public.eazn_approval_members m join public.eazn_approval_organizations o on o.id=m.organization_id
 where m.organization_id=p_org and m.user_id=p_user and m.archived_at is null and o.archived_at is null)
$$;
revoke all on function eazn_private.team_active_member(uuid,uuid) from public,anon,authenticated,service_role;
create function eazn_private.team_assigner(p_org uuid,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select eazn_private.team_active_member(p_org,p_user) and exists(
 select 1 from eazn_private.approval_admins a where a.organization_id=p_org and a.user_id=p_user)
$$;
revoke all on function eazn_private.team_assigner(uuid,uuid) from public,anon,authenticated,service_role;

-- Revocation survives removal/rejoining; previously assigned members cannot regain old work.
create function eazn_private.team_revoke_member() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='UPDATE' and (new.archived_at is null or old.archived_at is not null) then return new; end if;
 with changed as (
  update eazn_private.team_tasks t set status=case when t.status='completed' then 'completed' else 'revoked' end,assignee_id=null,next_check=null,revision=revision+1,updated_at=now()
  where t.organization_id=old.organization_id and (t.assignee_id=old.user_id or t.creator_id=old.user_id)
    and t.status not in ('cancelled','revoked')
  returning id,status
 )
 insert into eazn_private.team_task_events(task_id,actor_id,action,status)
 select id,auth.uid(),'membership_revoked',status from changed;
 if TG_OP='DELETE' then return old; end if;return new;
end $$;
revoke all on function eazn_private.team_revoke_member() from public,anon,authenticated,service_role;
create trigger eazn_team_work_member_revoked after delete or update of archived_at on public.eazn_approval_members
for each row execute function eazn_private.team_revoke_member();

create function eazn_private.team_work(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); org uuid; target uuid; task_id uuid; row_task eazn_private.team_tasks%rowtype;
 admin boolean; manager boolean; task_status text; action_note text; task_title text; task_instructions text;
 task_due date; check_date date; expected integer; page_offset integer;
begin
 if actor is null or not eazn_private.workspace_allowed(actor) then return jsonb_build_object('error','Workspace access is required.');end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>24000 then return jsonb_build_object('error','Invalid task details.');end if;
 if p_action='workspaces' then
  return jsonb_build_object('workspaces',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'can_assign',eazn_private.team_assigner(o.id,actor)) order by o.name,o.id)
   from public.eazn_approval_organizations o join public.eazn_approval_members m on m.organization_id=o.id
   where m.user_id=actor and m.archived_at is null and o.archived_at is null),'[]'::jsonb));
 end if;
 org:=(p_data->>'org')::uuid;
 if not eazn_private.team_active_member(org,actor) then return jsonb_build_object('error','This workspace is unavailable.');end if;
 admin:=eazn_private.team_assigner(org,actor);
 if p_action='list' then
  page_offset:=coalesce((p_data->>'offset')::integer,0);
  if page_offset<0 or page_offset>100000 then return jsonb_build_object('error','Invalid page.');end if;
  return jsonb_build_object('tasks',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc,x.id) from (
   select t.id,t.creator_id,t.assignee_id,t.title,t.instructions,t.due_date,t.next_check,t.status,t.result,t.review_note,t.revision,t.created_at,t.updated_at,
    (t.creator_id=actor and admin) as can_manage,
    (t.assignee_id=actor and t.status not in ('cancelled','revoked') and eazn_private.team_assigner(org,t.creator_id)) as can_work,
    (select coalesce(nullif(p.display_name,''),'Team member') from public.profiles p where p.user_id=t.creator_id) as assigned_by,
    case when t.creator_id=actor and admin then (select u.email from auth.users u where u.id=t.assignee_id) else null end as assignee_email
   from eazn_private.team_tasks t where t.organization_id=org and (
     (t.creator_id=actor and admin) or (t.assignee_id=actor and t.status not in ('cancelled','revoked') and eazn_private.team_assigner(org,t.creator_id)))
   order by t.updated_at desc,t.id limit 51 offset page_offset)x),'[]'::jsonb),
   'members',case when admin then coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'name',p.display_name) order by u.email)
     from public.eazn_approval_members m join auth.users u on u.id=m.user_id left join public.profiles p on p.user_id=u.id
     where m.organization_id=org and m.user_id<>actor and m.archived_at is null and eazn_private.workspace_allowed(m.user_id)),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 task_id:=(p_data->>'id')::uuid;
 if task_id is null then return jsonb_build_object('error','Choose a task.');end if;
 -- Serialize task mutations with the organization's existing membership management lock.
 perform pg_advisory_xact_lock(hashtextextended('eazn:members:'||org::text,0));
 if not eazn_private.team_active_member(org,actor) then return jsonb_build_object('error','This workspace is unavailable.');end if;
 admin:=eazn_private.team_assigner(org,actor);
 if p_action='create' then
  if not admin then return jsonb_build_object('error','Only a workspace administrator can delegate tasks.');end if;
  target:=(p_data->>'assignee')::uuid;
  task_title:=btrim(p_data->>'title');task_instructions:=btrim(p_data->>'instructions');task_due:=(p_data->>'due')::date;
  if target is null or target=actor or not eazn_private.team_active_member(org,target) then return jsonb_build_object('error','Select an active member of this workspace.');end if;
  if task_title is null or length(task_title) not between 1 and 160 or task_instructions is null or length(task_instructions) not between 1 and 3000 or task_due is null or task_due not between date '2000-01-01' and date '2100-12-31' then return jsonb_build_object('error','Enter a title, instructions and valid due date.');end if;
  insert into eazn_private.team_tasks(id,organization_id,creator_id,assignee_id,title,instructions,due_date)
  values(task_id,org,actor,target,task_title,task_instructions,task_due)
  on conflict(id) do nothing;
  if not found then
   if exists(select 1 from eazn_private.team_tasks t where t.id=task_id and t.organization_id=org and t.creator_id=actor and t.assignee_id=target and t.title=task_title and t.instructions=task_instructions and t.due_date=task_due)
    then return jsonb_build_object('ok',true);end if;
   return jsonb_build_object('error','The task identifier is already in use.');
  end if;
  insert into eazn_private.team_task_events(task_id,actor_id,action,status) values(task_id,actor,'created','assigned');
  return jsonb_build_object('ok',true);
 end if;
 select * into row_task from eazn_private.team_tasks t where t.id=task_id and t.organization_id=org for update;
 if not found then return jsonb_build_object('error','Task unavailable.');end if;
 manager:=admin and row_task.creator_id=actor;
 if not manager and not (row_task.assignee_id is not distinct from actor and row_task.status not in ('cancelled','revoked') and eazn_private.team_assigner(org,row_task.creator_id)) then
   return jsonb_build_object('error','Task unavailable.');end if;
 if p_action='history' then
  if not manager then return jsonb_build_object('error','Task history is available only to the assigning administrator.');end if;
  return jsonb_build_object('events',coalesce((select jsonb_agg(to_jsonb(x) order by x.event_id desc) from (
   select e.event_id,e.action,e.status,e.occurred_at,case when e.actor_id=actor then 'You' else coalesce(p.display_name,'Team member') end as actor
   from eazn_private.team_task_events e left join public.profiles p on p.user_id=e.actor_id where e.task_id=task_id order by e.event_id desc limit 100)x),'[]'::jsonb));
 end if;
 expected:=(p_data->>'revision')::integer;
 if expected is distinct from row_task.revision then return jsonb_build_object('error','Task changed. Refresh and review the latest version.');end if;
 action_note:=btrim(coalesce(p_data->>'note',''));
 if p_action='reassign' and manager and row_task.status not in ('completed','cancelled') then
  target:=(p_data->>'assignee')::uuid;
  if target is null or target=actor or target is not distinct from row_task.assignee_id or not eazn_private.team_active_member(org,target) then return jsonb_build_object('error','Select a different active member.');end if;
  update eazn_private.team_tasks set assignee_id=target,status='assigned',result='',review_note='',next_check=null,revision=revision+1,updated_at=now() where id=task_id;
  task_status:='assigned';
 elsif p_action='cancel' and manager and row_task.status not in ('completed','cancelled','revoked') then
  update eazn_private.team_tasks set status='cancelled',next_check=null,revision=revision+1,updated_at=now() where id=task_id;
  task_status:='cancelled';
 elsif p_action='approve' and manager and row_task.status='review' and eazn_private.team_active_member(org,row_task.assignee_id) then
  update eazn_private.team_tasks set status='completed',next_check=null,revision=revision+1,updated_at=now() where id=task_id;
  task_status:='completed';
 elsif p_action='return' and manager and row_task.status='review' and eazn_private.team_active_member(org,row_task.assignee_id) then
  if length(action_note) not between 1 and 1000 then return jsonb_build_object('error','Explain what needs revision.');end if;
  update eazn_private.team_tasks set status='in_progress',review_note=action_note,next_check=null,revision=revision+1,updated_at=now() where id=task_id;
  task_status:='in_progress';
 elsif not manager and p_action='start' and row_task.status in ('assigned','waiting') then
  update eazn_private.team_tasks set status='in_progress',next_check=null,revision=revision+1,updated_at=now() where id=task_id;
  task_status:='in_progress';
 elsif not manager and p_action='wait' and row_task.status in ('assigned','in_progress','waiting') then
  check_date:=(p_data->>'next_check')::date;
  if check_date is null or check_date not between date '2000-01-01' and date '2100-12-31' then return jsonb_build_object('error','Select a valid next-check date.');end if;
  if length(action_note) not between 1 and 5000 then return jsonb_build_object('error','Describe what you are waiting for.');end if;
  update eazn_private.team_tasks set status='waiting',next_check=check_date,result=action_note,revision=revision+1,updated_at=now() where id=task_id;
  task_status:='waiting';
 elsif not manager and p_action='submit' and row_task.status in ('assigned','in_progress','waiting') then
  if length(action_note) not between 1 and 5000 then return jsonb_build_object('error','Enter your proposed reply, meeting plan or completed work.');end if;
  update eazn_private.team_tasks set status='review',result=action_note,next_check=null,revision=revision+1,updated_at=now() where id=task_id;
  task_status:='review';
 else return jsonb_build_object('error','That action is not available for this task.');end if;
 insert into eazn_private.team_task_events(task_id,actor_id,action,status) values(task_id,actor,p_action,task_status);
 return jsonb_build_object('ok',true);
exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
 return jsonb_build_object('error','Invalid task details.');
end $$;
revoke all on function eazn_private.team_work(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function eazn_private.team_work(text,jsonb) to authenticated;
create function public.eazn_team_work(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select eazn_private.team_work(p_action,p_data) $$;
revoke all on function public.eazn_team_work(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.eazn_team_work(text,jsonb) to authenticated;
commit;
