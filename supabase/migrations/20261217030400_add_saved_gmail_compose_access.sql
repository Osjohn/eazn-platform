alter table public.eazn_google_links add column if not exists gmail_compose_sealed text;
comment on column public.eazn_google_links.gmail_compose_sealed is 'Encrypted Gmail compose OAuth refresh token, accessible only to backend service role.';
