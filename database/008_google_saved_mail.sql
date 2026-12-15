alter table public.eazn_google_links add column gmail_sealed text;
alter table public.eazn_google_requests add column keep_mail boolean not null default false;
grant update(gmail_sealed) on public.eazn_google_links to service_role;
