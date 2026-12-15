alter table public.eazn_google_requests
 add column purpose text not null default 'identity' check (purpose in ('identity','gmail','calendar')),
 add column sealed text;
