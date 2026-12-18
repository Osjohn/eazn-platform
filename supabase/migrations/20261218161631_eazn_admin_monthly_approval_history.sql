-- Existing records have no true submission timestamp; leave them null.
alter table public.eazn_team_purchase_requests add column if not exists requested_at timestamptz;
alter table public.eazn_team_purchase_requests alter column requested_at set default now();

create index if not exists eazn_approval_export_month_idx on public.eazn_team_purchase_requests
 (organization_id, coalesce(requested_at,updated_at),id);

create function eazn_private.export_approval_month(actor uuid, org uuid, month_key text)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare from_date date; begin_utc timestamptz; end_utc timestamptz; record_count bigint; snapshot jsonb;
begin
 if actor is null or not exists (
  select 1 from eazn_private.approval_admins a
  join public.eazn_approval_organizations w on w.id=a.organization_id and w.archived_at is null
  join public.eazn_approval_members m on m.organization_id=a.organization_id
    and m.user_id=a.user_id and m.role='reviewer' and m.archived_at is null
  join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
  where a.organization_id=org and a.user_id=actor
 ) then
  return jsonb_build_object('error','Only this workspace’s admin can export approvals.');
 end if;
 if month_key is null or month_key !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  or length(month_key)<>7 or left(month_key,4)='0000' then
  return jsonb_build_object('error','Choose a valid report month (YYYY-MM).');
 end if;
 from_date:=make_date(left(month_key,4)::int,right(month_key,2)::int,1);
 begin_utc:=from_date::timestamp at time zone 'UTC';
 end_utc:=(from_date+interval '1 month') at time zone 'UTC';

 with bounded as materialized (
  select r.id,r.item,r.amount,r.currency,r.reason,r.status,r.requested_at,r.updated_at,r.reviewed_at,r.review_note,
     r.requester_id,r.reviewed_by,coalesce(r.requested_at,r.updated_at) as report_at
  from public.eazn_team_purchase_requests r
  where r.organization_id=org and coalesce(r.requested_at,r.updated_at)>=begin_utc
   and coalesce(r.requested_at,r.updated_at)<end_utc
  order by coalesce(r.requested_at,r.updated_at),r.id limit 2001
 )
 select count(*),case when count(*)<=2000 then coalesce(jsonb_agg(jsonb_build_object(
   'request_id',b.id,'item',b.item,'amount',b.amount::text,'currency',b.currency,'reason',b.reason,
   'status',b.status,'requested_at',b.requested_at,'updated_at',b.updated_at,'reviewed_at',b.reviewed_at,
   'review_note',b.review_note,'requester',coalesce(req.email,b.requester_id::text),
   'reviewer',coalesce(rev.email,b.reviewed_by::text),'date_basis',case when b.requested_at is null then 'Last updated (legacy)' else 'Request date' end
 ) order by b.report_at,b.id),'[]'::jsonb) end
 into record_count,snapshot
 from bounded b left join auth.users req on req.id=b.requester_id
                left join auth.users rev on rev.id=b.reviewed_by;
 if record_count>2000 then
  return jsonb_build_object('error','This month has more than 2,000 approvals. No partial CSV was downloaded. Contact support for a complete export.');
 end if;
 return jsonb_build_object('rows',snapshot);
end$$;
revoke all on function eazn_private.export_approval_month(uuid,uuid,text) from public,anon,authenticated;
grant execute on function eazn_private.export_approval_month(uuid,uuid,text) to service_role;

create function public.eazn_export_approval_month(p_actor uuid,p_org uuid,p_month text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select eazn_private.export_approval_month(p_actor,p_org,p_month)
$$;
revoke all on function public.eazn_export_approval_month(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.eazn_export_approval_month(uuid,uuid,text) to service_role;
