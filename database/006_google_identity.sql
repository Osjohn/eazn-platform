create table public.eazn_google_links (
 user_id uuid primary key references auth.users(id) on delete cascade,
 subject text not null unique,
 email text not null,
 linked_at timestamptz not null default now()
);
create table public.eazn_google_requests (
 user_id uuid primary key references auth.users(id) on delete cascade,
 state text not null unique,
 verifier text not null,
 ticket text not null,
 expires_at timestamptz not null default now()+interval '10 minutes',
 subject text,
 email text
);
alter table public.eazn_google_links enable row level security;
alter table public.eazn_google_requests enable row level security;
revoke all on public.eazn_google_links, public.eazn_google_requests from public, anon, authenticated;
grant select,insert,delete on public.eazn_google_links to service_role;
grant select,insert,update,delete on public.eazn_google_requests to service_role;
