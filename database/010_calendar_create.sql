-- Only extend the allowed purposes of the existing restricted OAuth requests.
alter table public.eazn_google_requests
 drop constraint eazn_google_requests_purpose_check,
 add constraint eazn_google_requests_purpose_check
 check (purpose in ('identity','gmail','calendar','google-create','outlook-create'));
