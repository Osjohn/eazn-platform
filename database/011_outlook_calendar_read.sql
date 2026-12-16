-- Extend the allowed OAuth request purposes for read-only Outlook previews.
alter table public.eazn_google_requests
 drop constraint eazn_google_requests_purpose_check,
 add constraint eazn_google_requests_purpose_check
 check (purpose in ('identity','gmail','calendar','google-create','outlook-create','outlook-calendar'));
