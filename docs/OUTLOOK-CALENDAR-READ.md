# Outlook calendar reading

EazN reads the signed-in Microsoft account's primary calendar through Microsoft Graph after explicit consent. The preview requests `Calendars.Read` and offers an optional Keep Outlook connected setting. With consent, EazN stores an encrypted refresh token in a restricted Supabase table and uses it only for authenticated calendar previews. Remove saved access from the Outlook preview at any time. Session-only access remains available. Microsoft can require reconnection after revocation or expiry.

Try “Show my Outlook meetings tomorrow”, “What is my first Outlook meeting tomorrow?” or “Show my Outlook calendar meetings for December 17, 2026”. The connected accounts panel also has a View Outlook calendar button.

The server limits each query to eight days and returns at most 50 events. A partial result is indicated when more events exist. The supported date window is eight days in the past through fifteen days ahead. Calendar previews stay out of chat history and Gemini.

Apply `database/011_outlook_calendar_read.sql` after `database/010_calendar_create.sql` in a new sandbox. The live project's corresponding migration is `20261216100621_allow_outlook_calendar_read_requests`.

The live test on December 16 verified Microsoft consent and displayed “EazN Outlook integration test” on December 17, 10:00–10:30 AM Lagos time. Local tests cover the read-only scope, session isolation, replay, date routing and existing integration regressions.

Apply `database/012_saved_outlook_calendar.sql` for persistent access. The live migration name is `add_saved_outlook_calendar_access`.
