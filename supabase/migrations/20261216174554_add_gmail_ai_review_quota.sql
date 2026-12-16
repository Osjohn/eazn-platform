create table public.eazn_gmail_ai_quota (
  user_id uuid primary key references auth.users(id) on delete cascade,
  quota_day date not null,
  requests integer not null
);
alter table public.eazn_gmail_ai_quota enable row level security;
revoke all on public.eazn_gmail_ai_quota from public,anon,authenticated;
create function public.eazn_allow_gmail_ai_review(account_id uuid)
returns boolean language sql security definer set search_path = ''
as $$
  with used as (
   insert into public.eazn_gmail_ai_quota as quota(user_id,quota_day,requests)
   values(account_id,(now() at time zone 'UTC')::date,1)
   on conflict(user_id) do update
   set quota_day=excluded.quota_day,
       requests=case when quota.quota_day=excluded.quota_day then quota.requests+1 else 1 end
   where quota.quota_day<>excluded.quota_day or quota.requests<20
   returning user_id
  )
  select exists(select 1 from used);
$$;
revoke all on function public.eazn_allow_gmail_ai_review(uuid) from public,anon,authenticated;
grant execute on function public.eazn_allow_gmail_ai_review(uuid) to service_role;
