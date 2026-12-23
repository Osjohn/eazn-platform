begin;
create table eazn_private.chat_worker_state (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 probe_passed_at timestamptz,
 last_success_at timestamptz,
 last_failure_at timestamptz,
 completed bigint not null default 0,
 failures bigint not null default 0
);
alter table eazn_private.chat_worker_state enable row level security;
revoke all on eazn_private.chat_worker_state from public,anon,authenticated,service_role;
insert into eazn_private.chat_worker_state(singleton) values(true);
do $$ begin
 if not exists(select 1 from vault.secrets where name='eazn_chat_worker_v1') then
  perform vault.create_secret(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'eazn_chat_worker_v1');
 end if;
end $$;

create function eazn_private.chat_worker_allowed(p_secret text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(length(p_secret)=64 and p_secret=(select decrypted_secret from vault.decrypted_secrets where name='eazn_chat_worker_v1'),false);
$$;
revoke all on function eazn_private.chat_worker_allowed(text) from public,anon,authenticated,service_role;

create function public.eazn_chat_worker_authorized(p_secret text)
returns boolean language sql stable security definer set search_path='' as $$
 select eazn_private.chat_worker_allowed(p_secret)
$$;
create function public.eazn_chat_worker_record_probe(p_secret text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not eazn_private.chat_worker_allowed(p_secret) then return false;end if;
 update eazn_private.chat_worker_state set probe_passed_at=clock_timestamp() where singleton;
 return found;
end $$;

-- Claim the exact existing n8n queue and use its existing leased worker contract.
-- The initial rollout is disabled; no real jobs can be claimed before cutover.
create function public.eazn_chat_worker_claim(p_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j record; a int; u uuid;
begin
 if not eazn_private.chat_worker_allowed(p_secret) then raise exception 'Not authorized' using errcode='42501';end if;
 if not exists(select 1 from eazn_private.chat_worker_state where singleton and enabled) then return null;end if;
 select * into j from eazn_worker.claim_turn();
 if j.ticket is null then return null;end if;
 select user_id,attempts into u,a from public.eazn_turns where lease=j.ticket and reply is null;
 if u is null then return null;end if;
 if not eazn_private.workspace_allowed(u) then
   perform eazn_worker.finish_turn(j.ticket,'Workspace access is no longer available.');
   return null;
 end if;
 return jsonb_build_object('ticket',j.ticket,'attempt',a,'payload',j.payload);
end $$;

create function public.eazn_chat_worker_finish(p_secret text,p_ticket uuid,p_reply text,p_success boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid; saved boolean;
begin
 if not eazn_private.chat_worker_allowed(p_secret) then raise exception 'Not authorized' using errcode='42501';end if;
 if p_reply is null or length(p_reply)>16000 then return false;end if;
 select user_id into u from public.eazn_turns where lease=p_ticket and reply is null for update;
 if u is null then return false;end if;
 if not eazn_private.workspace_allowed(u) then
   return eazn_worker.finish_turn(p_ticket,'Workspace access is no longer available.');
 end if;
 saved:=eazn_worker.finish_turn(p_ticket,p_reply);
 if saved then
   if p_success then
     update eazn_private.chat_worker_state set completed=completed+1,last_success_at=clock_timestamp() where singleton;
   else
     update eazn_private.chat_worker_state set failures=failures+1,last_failure_at=clock_timestamp() where singleton;
   end if;
 end if;
 return saved;
end $$;

create function public.eazn_chat_worker_retry(p_secret text,p_ticket uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not eazn_private.chat_worker_allowed(p_secret) then raise exception 'Not authorized' using errcode='42501';end if;
 -- Invalidate this lease, without consuming an extra attempt; retry roughly a minute later.
 update public.eazn_turns set lease=null,claimed_at=now()-interval '4 minutes'
 where lease=p_ticket and reply is null and attempts<3;
 if not found then return false;end if;
 update eazn_private.chat_worker_state set failures=failures+1,last_failure_at=clock_timestamp() where singleton;
 return true;
end $$;

revoke all on function public.eazn_chat_worker_authorized(text),public.eazn_chat_worker_record_probe(text),public.eazn_chat_worker_claim(text),public.eazn_chat_worker_finish(text,uuid,text,boolean),public.eazn_chat_worker_retry(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.eazn_chat_worker_authorized(text),public.eazn_chat_worker_record_probe(text),public.eazn_chat_worker_claim(text),public.eazn_chat_worker_finish(text,uuid,text,boolean),public.eazn_chat_worker_retry(text,uuid) to service_role;

-- pg_net stores queued headers temporarily. Existing invitation worker already uses this restricted queue.
revoke all on net.http_request_queue from public,anon,authenticated;
create function eazn_private.chat_worker_dispatch(p_probe boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare t text;
begin
 if not p_probe and (not exists(select 1 from eazn_private.chat_worker_state where singleton and enabled)
       or not exists(select 1 from public.eazn_turns where reply is null and attempts<3 and (claimed_at is null or claimed_at<now()-interval '5 minutes'))) then return null;end if;
 select decrypted_secret into t from vault.decrypted_secrets where name='eazn_chat_worker_v1';
 if t is null then return null;end if;
 return net.http_post(url:='https://project.example.invalid/functions/v1/chat-worker',
    headers:=jsonb_build_object('Content-Type','application/json','x-eazn-chat-worker',t),
    body:=jsonb_build_object('mode',case when p_probe then 'probe' else 'work' end),timeout_milliseconds:=70000);
end $$;
revoke all on function eazn_private.chat_worker_dispatch(boolean) from public,anon,authenticated,service_role;
select cron.schedule('eazn-chat-worker-recovery','* * * * *',$cron$select eazn_private.chat_worker_dispatch(false);$cron$);
commit;
