create table public.eazn_web_answers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid not null,
  prompt text not null check (char_length(prompt) between 5 and 240),
  query text not null check (char_length(query) between 5 and 240),
  answer text not null check (char_length(answer) between 1 and 2500),
  sources jsonb not null check (jsonb_typeof(sources) = 'array' and jsonb_array_length(sources) between 1 and 4),
  checked_at timestamptz not null default now()
);
alter table public.eazn_web_answers enable row level security;
create index eazn_web_answers_recent on public.eazn_web_answers (user_id, checked_at desc);
create index eazn_web_answers_thread on public.eazn_web_answers (user_id, thread_id, checked_at desc);
revoke all on public.eazn_web_answers from public, anon, authenticated;
grant select on public.eazn_web_answers to authenticated;
grant select, insert on public.eazn_web_answers to service_role;
create policy eazn_web_answers_own_select on public.eazn_web_answers
  for select to authenticated using (user_id = (select auth.uid()));
