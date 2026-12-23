begin;
create table eazn_private.approval_email_outbox (
 invite_id uuid primary key, organization_id uuid not null, actor_id uuid not null, assigned_role text not null,
 status text not null default 'queued' check(status in ('queued','processing','submitted','failed','not_confirmed','cancelled')),
 created_at timestamptz not null default now(), next_try timestamptz not null default now(),
 first_uncertain_at timestamptz, last_attempt_at timestamptz, attempt_id uuid, attempts integer not null default 0,
 submitted_at timestamptz
);
alter table eazn_private.approval_email_outbox enable row level security;
revoke all on eazn_private.approval_email_outbox from public,anon,authenticated,service_role;
create index approval_email_outbox_due on eazn_private.approval_email_outbox(next_try,created_at) where status in ('queued','processing');
create index approval_email_outbox_org on eazn_private.approval_email_outbox(organization_id);

-- Save invitations and their notification work together. Never backfill old invitations.
create function public.eazn_save_invites_with_email(p_actor uuid,p_org uuid,p_rows jsonb,p_bulk boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare prior uuid[]; count_queued integer; answer jsonb;
begin
 if not eazn_private.workspace_allowed(p_actor) or not exists(
   select 1 from eazn_private.approval_admins a join public.eazn_approval_organizations o on o.id=a.organization_id
   where a.user_id=p_actor and a.organization_id=p_org and o.archived_at is null
 ) then return jsonb_build_object('error','Only this workspace’s admin can invite members.'); end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then return jsonb_build_object('error','Enter employee emails and roles.');end if;
 if jsonb_array_length(p_rows) not between 1 and 100 then return jsonb_build_object('error','Enter 1–100 employee emails.');end if;
 perform pg_advisory_xact_lock(hashtextextended('eazn:members:'||p_org::text,0));
 select coalesce(array_agg(i.id),'{}'::uuid[]) into prior from eazn_private.approval_invitations i
 where i.organization_id=p_org and i.email in (select lower(btrim(x->>'email')) from jsonb_array_elements(p_rows) x);
 if p_bulk then
   answer:=public.eazn_bulk_approval_invite(p_actor,p_org,p_rows,false)-'delivery';
 else
   if jsonb_array_length(p_rows)<>1 then return jsonb_build_object('error','Enter one employee email.');end if;
   answer:=public.eazn_manage_approval_members(p_actor,'invite',(p_rows->0)||jsonb_build_object('org',p_org));
 end if;
 if answer->>'ok' is distinct from 'true' then return answer;end if;
 insert into eazn_private.approval_email_outbox(invite_id,organization_id,actor_id,assigned_role)
 select i.id,i.organization_id,p_actor,i.role from eazn_private.approval_invitations i
 where i.organization_id=p_org and not (i.id=any(prior)) and i.expires_at>now()
 and i.email in (select lower(btrim(x->>'email')) from jsonb_array_elements(p_rows) x)
 on conflict(invite_id) do nothing;
 get diagnostics count_queued=row_count;
 return answer||jsonb_build_object('queued',count_queued,'notification',case when count_queued>0 then 'queued' else 'already_pending' end);
end $$;

create function public.eazn_approval_email_status(p_actor uuid,p_org uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not eazn_private.workspace_allowed(p_actor) or not exists(
   select 1 from eazn_private.approval_admins a join public.eazn_approval_organizations o on o.id=a.organization_id
   where a.user_id=p_actor and a.organization_id=p_org and o.archived_at is null
 ) then raise exception 'Workspace admin access is required' using errcode='42501';end if;
 return coalesce((select jsonb_object_agg(q.invite_id, q.status) from eazn_private.approval_email_outbox q
   join eazn_private.approval_invitations i on i.id=q.invite_id
   where q.organization_id=p_org and i.expires_at>now()),'{}'::jsonb);
end $$;

create function eazn_private.approval_mail_worker_allowed(p_secret text) returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce(length(p_secret)=64 and p_secret=(select v.decrypted_secret from vault.decrypted_secrets v where v.name='eazn_approval_mail_worker_v1'),false)
$$;
revoke all on function eazn_private.approval_mail_worker_allowed(text) from public,anon,authenticated,service_role;

create function public.eazn_claim_queued_approval_email(p_secret text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j record; i eazn_private.approval_invitations%rowtype; reservation jsonb; job_id uuid:=gen_random_uuid();
begin
 if not eazn_private.approval_mail_worker_allowed(p_secret) then raise exception 'Not authorized' using errcode='42501';end if;
 -- The existing quota function serializes rate-limit reservations for single and bulk email.
 for j in select q.* from eazn_private.approval_email_outbox q join (
   select v.invite_id,row_number() over(partition by v.actor_id order by v.next_try,v.created_at,v.invite_id) actor_position
   from eazn_private.approval_email_outbox v where v.status in ('queued','processing') and v.next_try<=now()
 ) ranked on ranked.invite_id=q.invite_id
   where q.status in ('queued','processing') and q.next_try<=now()
   order by ranked.actor_position,q.next_try,q.created_at,q.invite_id limit 30 for update of q skip locked
 loop
   select * into i from eazn_private.approval_invitations v where v.id=j.invite_id and v.organization_id=j.organization_id and v.expires_at>now();
   if not found or not eazn_private.workspace_allowed(j.actor_id) or not exists(
     select 1 from eazn_private.approval_admins a join public.eazn_approval_organizations o on o.id=a.organization_id
     where a.user_id=j.actor_id and a.organization_id=j.organization_id and o.archived_at is null
   ) then
     update eazn_private.approval_email_outbox set status='cancelled',attempt_id=null where invite_id=j.invite_id;
     continue;
   end if;
   if j.status='processing' then j.first_uncertain_at:=coalesce(j.first_uncertain_at,j.last_attempt_at,now()); end if;
   if j.first_uncertain_at<now()-interval '22 hours' then
     update eazn_private.approval_email_outbox set status='not_confirmed',attempt_id=null where invite_id=j.invite_id;continue;
   end if;
   if j.attempts>0 and j.assigned_role is distinct from i.role then
     update eazn_private.approval_email_outbox set status=case when j.first_uncertain_at is not null then 'not_confirmed' else 'failed' end,attempt_id=null where invite_id=j.invite_id;continue;
   end if;
   if j.attempts>=36 then
     update eazn_private.approval_email_outbox set status=case when j.first_uncertain_at is not null then 'not_confirmed' else 'failed' end,attempt_id=null where invite_id=j.invite_id;continue;
   end if;
   if j.attempts=0 then
     reservation:=eazn_private.claim_approval_email(j.actor_id,j.organization_id,i.email,i.role);
     if reservation->>'status'='rate_limited' then
       update eazn_private.approval_email_outbox set next_try=now()+interval '15 minutes' where invite_id=j.invite_id;continue;
     elsif reservation->>'status'='already_attempted' then
       update eazn_private.approval_email_outbox set status='not_confirmed',attempt_id=null where invite_id=j.invite_id;continue;
     elsif reservation->>'newly_created' is distinct from 'true' then
       update eazn_private.approval_email_outbox set status='failed',attempt_id=null where invite_id=j.invite_id;continue;
     end if;
   end if;
   update eazn_private.approval_email_outbox set status='processing',assigned_role=case when j.attempts=0 then i.role else j.assigned_role end,
      attempts=j.attempts+1,attempt_id=job_id,first_uncertain_at=j.first_uncertain_at,last_attempt_at=now(),
      next_try=now()+interval '15 minutes' where invite_id=j.invite_id;
   return jsonb_build_object('id',j.invite_id,'attempt_id',job_id,'email',i.email,'role',case when j.attempts=0 then i.role else j.assigned_role end);
 end loop;
 return null;
end $$;

create function public.eazn_finish_queued_approval_email(p_secret text,p_invite uuid,p_attempt uuid,p_result text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not eazn_private.approval_mail_worker_allowed(p_secret) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_result is null or p_result not in ('submitted','failed','rate_limited','uncertain') then return false;end if;
 update eazn_private.approval_email_outbox set
  status=case when p_result in ('rate_limited','uncertain') then 'queued'
              when p_result='failed' and first_uncertain_at is not null then 'not_confirmed' else p_result end,
  next_try=case when p_result='rate_limited' then now()+interval '1 hour' else now()+interval '30 minutes' end,
  first_uncertain_at=case when p_result='uncertain' then coalesce(first_uncertain_at,last_attempt_at) else first_uncertain_at end,
  submitted_at=case when p_result='submitted' then now() else null end, attempt_id=null
 where invite_id=p_invite and attempt_id=p_attempt and status='processing';
 return found;
end $$;
revoke all on function public.eazn_save_invites_with_email(uuid,uuid,jsonb,boolean),public.eazn_approval_email_status(uuid,uuid),
 public.eazn_claim_queued_approval_email(text),public.eazn_finish_queued_approval_email(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.eazn_save_invites_with_email(uuid,uuid,jsonb,boolean),public.eazn_approval_email_status(uuid,uuid),
 public.eazn_claim_queued_approval_email(text),public.eazn_finish_queued_approval_email(text,uuid,uuid,text) to service_role;
commit;
