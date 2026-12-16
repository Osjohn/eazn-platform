alter table public.eazn_google_requests
  drop constraint eazn_google_requests_purpose_check,
  add constraint eazn_google_requests_purpose_check check
  (purpose in ('identity','gmail','calendar','google-create','outlook-create','outlook-calendar','google-mail','outlook-mail'));

create table public.eazn_action_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  operation text not null check (operation in ('mail-draft','mail-send')),
  request_hash text not null,
  status text not null check (status in ('pending','saved','sent','uncertain')),
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
alter table public.eazn_action_receipts enable row level security;
revoke all on public.eazn_action_receipts from public, anon, authenticated;
grant select, insert, update, delete on public.eazn_action_receipts to service_role;
