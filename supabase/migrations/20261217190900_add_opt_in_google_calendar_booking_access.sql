alter table public.eazn_google_links
  add column if not exists calendar_write_sealed text;
