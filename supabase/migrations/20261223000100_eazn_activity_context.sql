-- History remains owner-only under existing SELECT and restrictive access policies.
-- Nullable fields preserve old records and compatibility with old Edge writers.
alter table public.eazn_activity_history
  add column actor_email text check (char_length(actor_email) between 1 and 320),
  add column action_context text check (char_length(action_context) between 1 and 160);

-- Browser clients can read these fields only through existing owner policies.
-- Do not expose source IDs or add authenticated INSERT/UPDATE privileges.
grant select (actor_email, action_context) on public.eazn_activity_history to authenticated;

comment on column public.eazn_activity_history.actor_email is
  'Snapshot of verified EazN auth account email that confirmed the action, never a provider recipient or a client-supplied label.';
comment on column public.eazn_activity_history.action_context is
  'Review-bound email subject or meeting title only; no body, attendees or recipients.';
