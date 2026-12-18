-- User-owned Work Queue. Apply before publishing the matching frontend.
create table public.eazn_tasks (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  note text not null default '' check (length(note) <= 1000),
  due_date date check (due_date between date '2000-01-01' and date '2100-12-31'),
  remind_on date check (remind_on between date '2000-01-01' and date '2100-12-31'),
  done boolean not null default false,
  source_type text not null default 'manual' check (source_type in ('manual','gmail','chat')),
  source_ref text,
  created_at timestamptz not null default now(),
  constraint eazn_task_source check (
    (source_type = 'manual' and source_ref is null)
    or (source_type = 'gmail' and source_ref is not null and source_ref ~ '^[A-Za-z0-9_-]{1,128}$')
    or (source_type = 'chat' and source_ref is not null and source_ref ~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$')
  ),
  constraint eazn_task_reminder_order check (due_date is null or remind_on is null or remind_on <= due_date)
);
create index eazn_tasks_owner_queue on public.eazn_tasks (user_id,done,due_date,created_at desc,id);
alter table public.eazn_tasks enable row level security;
revoke all on public.eazn_tasks from public, anon, authenticated;
grant select on public.eazn_tasks to authenticated;
grant insert (id,title,note,due_date,remind_on,source_type,source_ref) on public.eazn_tasks to authenticated;
grant update (title,note,due_date,remind_on,done) on public.eazn_tasks to authenticated;
create policy task_owner_read on public.eazn_tasks for select to authenticated
  using ((select auth.uid()) = user_id);
create policy task_owner_add on public.eazn_tasks for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy task_owner_change on public.eazn_tasks for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
