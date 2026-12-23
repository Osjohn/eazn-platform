begin;
create extension if not exists pg_net with schema extensions;
revoke all on net.http_request_queue from public,anon,authenticated;
do $$ begin
 if not exists (select 1 from vault.secrets where name='eazn_approval_mail_worker_v1') then
  perform vault.create_secret(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'eazn_approval_mail_worker_v1');
 end if;
end $$;
-- A dedicated worker token only. No service key, provider credentials or customer data in the cron command.
select cron.schedule('eazn-invitation-email-delivery','*/5 * * * *', $cron$
 select net.http_post(
   url:='https://project.example.invalid/functions/v1/approval-invite-mail-worker',
   headers:=jsonb_build_object('Content-Type','application/json','x-eazn-worker',
     (select decrypted_secret from vault.decrypted_secrets where name='eazn_approval_mail_worker_v1')),
   body:='{}'::jsonb,timeout_milliseconds:=30000)
 where exists(select 1 from eazn_private.approval_email_outbox where status in ('queued','processing') and next_try<=now())
 $cron$);
commit;
