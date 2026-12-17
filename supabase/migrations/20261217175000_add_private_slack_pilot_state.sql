-- copy this SQL into it. Ordinary roles cannot use this state/token table.
begin;
create table public.eazn_slack_ephemeral (
  key text primary key,
  owner uuid not null references auth.users (id) on delete cascade,
  session uuid not null,
  kind text not null check (kind in ('state','complete','grant','approve')),
  expires_at timestamptz not null,
  sealed text check (char_length(sealed) <= 32768),
  check (char_length(key)=43),
  check ((kind='state' and sealed is null) or (kind<>'state' and sealed is not null))
);
create index on public.eazn_slack_ephemeral (owner,session,kind);
create index on public.eazn_slack_ephemeral (expires_at);
alter table public.eazn_slack_ephemeral enable row level security;
revoke all on public.eazn_slack_ephemeral from public, anon, authenticated;
grant select, insert, delete on public.eazn_slack_ephemeral to service_role;
commit;
-- Operator-owned expiry cleanup task (e.g., hourly): no reads of Slack APIs.
-- DELETE FROM public.eazn_slack_ephemeral WHERE expires_at < now();
