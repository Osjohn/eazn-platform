-- Apply after 011_outlook_calendar_read.sql.
create table public.eazn_outlook_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 subject text not null,
 email text not null,
 sealed_refresh text not null,
 linked_at timestamptz not null default now()
);
alter table public.eazn_outlook_connections enable row level security;
revoke all on public.eazn_outlook_connections from public, anon, authenticated;
grant select, insert, update, delete on public.eazn_outlook_connections to service_role;
