-- Add only sender-private, reviewed To addresses. Existing rows remain intact.
alter table public.eazn_activity_history
  add column recipient_addresses text[]
  check (recipient_addresses is null or
    (operation='mail-send' and cardinality(recipient_addresses) between 1 and 50));
grant select (recipient_addresses) on public.eazn_activity_history to authenticated;
comment on column public.eazn_activity_history.recipient_addresses is
  'Reviewed To addresses for a confirmed send; visible only to the originating EazN account under existing RLS.';
