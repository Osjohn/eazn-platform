create table public.eazn_zoom_oauth (
  state text primary key,
  ticket text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  expires_at timestamptz not null,
  status text not null default 'waiting' check (status in ('waiting','processing','ready')),
  "grant" text
);
create index eazn_zoom_oauth_expiry on public.eazn_zoom_oauth (expires_at);
create table public.eazn_zoom_writes (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  request_hash text not null,
  result text,
  primary key (user_id,request_id)
);
alter table public.eazn_zoom_oauth enable row level security;
alter table public.eazn_zoom_writes enable row level security;
revoke all on public.eazn_zoom_oauth, public.eazn_zoom_writes from public,anon,authenticated;
grant select,insert,update,delete on public.eazn_zoom_oauth, public.eazn_zoom_writes to service_role;
