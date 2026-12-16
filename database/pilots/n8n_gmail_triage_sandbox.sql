-- Apply only to a disposable Supabase project or branch.
create schema eazn_mail_pilot;
revoke all on schema eazn_mail_pilot from public, anon, authenticated;
create table eazn_mail_pilot.results (
  fixture_id text check (fixture_id in ('synthetic-001','synthetic-002','synthetic-003','synthetic-004','synthetic-005')),
  provider text check (provider in ('fixture','gemini')),
  category text not null check (category in ('reply','action','informational','review')),
  reason text not null check (length(reason) <= 240),
  draft text not null check (length(draft) <= 2000),
  review_state text generated always as (
    case category when 'reply' then 'awaiting_approval'
      when 'review' then 'needs_review' else 'no_send' end
  ) stored,
  updated_at timestamptz not null default now(),
  check ((category = 'reply' and length(btrim(draft)) > 0) or (category <> 'reply' and draft = '')),
  primary key (fixture_id, provider)
);
alter table eazn_mail_pilot.results enable row level security;
revoke all on table eazn_mail_pilot.results from public, anon, authenticated;
create function eazn_mail_pilot.record_result(
  p_fixture text, p_provider text, p_category text, p_reason text, p_draft text
) returns table (fixture_id text, provider text, category text, review_state text)
language sql security definer set search_path = ''
as $$
  insert into eazn_mail_pilot.results as result (fixture_id, provider, category, reason, draft)
  values (p_fixture, p_provider, p_category, p_reason, p_draft)
  on conflict on constraint results_pkey do update set
    category=excluded.category, reason=excluded.reason, draft=excluded.draft, updated_at=now()
  returning result.fixture_id, result.provider, result.category, result.review_state;
$$;
revoke all on function eazn_mail_pilot.record_result(text,text,text,text,text) from public, anon, authenticated;
-- Grant only schema USAGE and function EXECUTE to the dedicated sandbox login used by n8n.
