# Hosted beta source sync

This is a source sync, not a deployment. It brings the public template up to the hosted beta's interface, Gmail booking handoff, Google Meet, opt-in Calendar booking access, account sign-in behavior, notifications, and Slack pilot adapter. It also includes the conversational case where a short or misspelled question refers to the topic immediately preceding it.

## Configuration stays private

- Set the Supabase URL and publishable key in the ignored local HTML, as described in the README. Deploy with your own Supabase and OAuth settings. Do not commit a filled local copy.
- The Slack pilot stays off unless the operator configures its exact HTTPS app origin, Slack client ID and secret, encryption key, Slack workspace ID and EazN user allowlist. Set these as Edge Function secrets, not in committed files. Use only the approved workspace and test users. Add an expiry cleanup schedule for ephemeral state before enabling it. No chat history is sent to an AI provider by the pilot.
- Google Calendar read-only and booking permissions are separate. Persistent booking access is opt-in and removable. A booking or a Google Meet link is requested only after the user confirms the calendar change. Booking status is remembered per browser; it does not mean an email was sent.
- Public web checking is a user-opened search, not live web browsing inside EazN. Gemini access to real email is separately gated; this source sync does not change provider settings.
- For upgrades, apply the memory database patch after the matching base schema and apply the Supabase migrations before updating Edge Functions. Both `google-connection` and `google-oauth-callback` import the same Google implementation and must be released together when OAuth consent changes. Verify provider authorization in an approved test account. Do not deploy as a side effect of merging this PR.

## Verification

Run `python tests/check.py` and `node --test tests/*.cjs tests/booking-handoff.mjs tests/booking-route.mjs tests/slack-pilot.mjs`. These use local fixtures; they do not send email, book events, or access a real Slack workspace.
