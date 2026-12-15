alter table public.eazn_google_links add column calendar_sealed text;
alter table public.eazn_google_requests add column keep_calendar boolean not null default false;
grant update(calendar_sealed) on public.eazn_google_links to service_role;
