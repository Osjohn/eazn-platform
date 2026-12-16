alter table public.eazn_action_receipts
 add column follow_up_due timestamptz,
 add column follow_up_thread text,
 add column follow_up_message text,
 add column follow_up_subject text;
create index eazn_action_receipts_follow_up_due
 on public.eazn_action_receipts (user_id, follow_up_subject, follow_up_due)
 where follow_up_due is not null;
