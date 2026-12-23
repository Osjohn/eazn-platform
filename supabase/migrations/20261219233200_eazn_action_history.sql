-- Metadata only: no mail bodies, recipients, meeting titles, attendees or join secrets.
create table public.eazn_activity_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  operation text not null check (operation in ('mail-send','meeting-book')),
  provider text check (provider in ('gmail','google-calendar','outlook','zoom')),
  status text not null check (status in ('completed','failed','unconfirmed')),
  event_at timestamptz not null default now(),
  result_url text check (length(result_url) <= 2048 and status = 'completed'),
  primary key (user_id, operation, request_id)
);
alter table public.eazn_activity_history enable row level security;
revoke all on table public.eazn_activity_history from public, anon, authenticated;
grant select (operation, provider, status, event_at, result_url) on public.eazn_activity_history to authenticated;
grant select, insert, update on public.eazn_activity_history to service_role;
create policy eazn_activity_read_own on public.eazn_activity_history for select to authenticated
using ((select auth.uid()) = user_id);
create index eazn_activity_history_recent on public.eazn_activity_history (user_id, event_at desc);

-- Backfill only mail outcomes actually recorded by the established server ledger.
insert into public.eazn_activity_history (user_id, request_id, operation, status, event_at)
select r.user_id, r.request_id, r.operation, case when r.status='sent' then 'completed' else 'unconfirmed' end, r.created_at
from public.eazn_action_receipts r join auth.users u on u.id=r.user_id
where r.operation='mail-send' and r.status in ('sent','uncertain')
on conflict do nothing;
