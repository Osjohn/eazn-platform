alter table public.eazn_action_receipts
 add column if not exists reply_source text,
 add column if not exists reply_recipient text,
 add column if not exists reply_account text;
create index if not exists eazn_reply_source_lookup
 on public.eazn_action_receipts (user_id, reply_account, reply_source)
 where status = 'sent' and reply_source is not null;

create table if not exists public.eazn_outlook_mail_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 subject text not null,
 email text not null,
 sealed_refresh text not null,
 linked_at timestamptz not null default now()
);
alter table public.eazn_outlook_mail_connections enable row level security;
revoke all on public.eazn_outlook_mail_connections from public, anon, authenticated;
grant select, insert, update, delete on public.eazn_outlook_mail_connections to service_role;

alter table public.eazn_google_requests drop constraint eazn_google_requests_purpose_check;
alter table public.eazn_google_requests add constraint eazn_google_requests_purpose_check
 check (purpose in ('identity','gmail','calendar','google-create','outlook-create','outlook-calendar','outlook-inbox','google-mail','outlook-mail'));
