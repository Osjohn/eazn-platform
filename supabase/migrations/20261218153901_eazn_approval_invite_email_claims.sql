create table eazn_private.approval_email_claims(
 invite_id uuid primary key,
 actor_id uuid not null,
 recipient_hash text not null,
 claimed_at timestamptz not null default now()
);
create index approval_email_claims_time on eazn_private.approval_email_claims(claimed_at);
alter table eazn_private.approval_email_claims enable row level security;
revoke all on eazn_private.approval_email_claims from public,anon,authenticated;
create function eazn_private.claim_approval_email(actor uuid, org uuid, recipient text, expected_role text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target eazn_private.approval_invitations%rowtype; recipient_key text;
begin
 if not exists(select 1 from eazn_private.approval_admins a where a.organization_id=org and a.user_id=actor)
  or not exists(select 1 from auth.users where id=actor and email_confirmed_at is not null) then
  return jsonb_build_object('status','not_sent');
 end if;
 perform pg_advisory_xact_lock(hashtextextended('eazn:approval-email-claims',0));
 select * into target from eazn_private.approval_invitations i
 where i.organization_id=org and i.email=lower(btrim(recipient)) and i.role=expected_role and i.expires_at>now();
 if not found then return jsonb_build_object('status','not_sent'); end if;
 if exists(select 1 from eazn_private.approval_email_claims where invite_id=target.id) then
  return jsonb_build_object('status','already_attempted');
 end if;
 recipient_key:=encode(sha256(convert_to(target.email,'UTF8')),'hex');
 if (select count(*) from eazn_private.approval_email_claims where claimed_at>now()-interval '24 hours')>=40
 or (select count(*) from eazn_private.approval_email_claims where actor_id=actor and claimed_at>now()-interval '1 hour')>=10
 or (select count(*) from eazn_private.approval_email_claims where recipient_hash=recipient_key and claimed_at>now()-interval '24 hours')>=2 then
  return jsonb_build_object('status','rate_limited');
 end if;
 insert into eazn_private.approval_email_claims(invite_id,actor_id,recipient_hash) values(target.id,actor,recipient_key);
 return jsonb_build_object('id',target.id,'email',target.email,'role',target.role,'newly_created',true);
end $$;
revoke all on function eazn_private.claim_approval_email(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function eazn_private.claim_approval_email(uuid,uuid,text,text) to service_role;
create function public.eazn_claim_approval_email(p_actor uuid,p_org uuid,p_recipient text,p_role text)
returns jsonb language sql security invoker set search_path='' as $$
select eazn_private.claim_approval_email(p_actor,p_org,p_recipient,p_role)
$$;
revoke all on function public.eazn_claim_approval_email(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.eazn_claim_approval_email(uuid,uuid,text,text) to service_role;
