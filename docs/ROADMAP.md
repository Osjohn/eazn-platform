# MVP roadmap

This table tracks the original repository workstreams. Some workstreams overlap. The next implementation task is structured intent routing.

| Workstream | Evidence today | Remaining acceptance criteria |
|---|---|---|
| 1. Central AI | Private Gemini chat and honest handling of missing integrations | Validate structured intents, ambiguous requests and multi-step plans |
| 2. Productivity | Drafting and task extraction from supplied text | Read-only integrations, write approvals and failure handling |
| 3. Data | PostgreSQL memory, profiles, scoped turns and baseline migration | Retention, audit trail and recovery |
| 4. Interface | Hosted sign-in, signup redirects and memory controls | Provider account connections and pending approval views |
| 5. Backend | Postgres event, scoped claim, lease-checked reply | Durable wake-up, retry scheduling, rate limits and monitoring |
| 6. Security | User-level row isolation and restricted database login | Organisation isolation, RBAC, credential rotation and log policy |
| 7. QA and deployment | Hosted signup and repeatable local checks | Pilot review and workflow activation approval |

## Release gates

- [x] Private editor workflow exercised with Gemini.
- [x] Authenticated UI and preference recall exercised across threads.
- [x] Isolation and replay checks exercised with synthetic identities.
- [x] Verify sending domain, branded signup delivery and second-account sign-in.
- [x] Verify HTTPS signup return, hosted sign-in and saved preference retrieval.
- [x] Test password recovery.
- [ ] Reimport both sanitized templates into an isolated n8n sandbox.
- [ ] Owner review and merge approval.
- [ ] Separate approval before publishing or activating workflows.

## Email and calendar pilot

Select Draft email or Plan event under a reply. Review the edited content and choose Google or Microsoft 365. Opening a provider includes the reviewed fields in a URL, which can remain in history. Avoid sensitive content. Verify the destination account and the populated fields before sending or saving. Closing the review discards the local form. The original chat stays in history.

Offline browser tests intercept the handoff. Live provider rendering remains unverified. No mailbox access, availability checks, invitations or automatic writes are enabled. Future direct access requires individual consent and a separate connection per user. Start with Google, then Microsoft 365.

## Google identity testing

Apply database/006_google_identity.sql once. Access to both tables is limited to the backend. RLS deliberately has no client policies. Deploy both functions with the shared module. The callback accepts Google's public redirect. The connection handler verifies the bearer token via Supabase Auth before accessing records. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Edge Function Secrets. Register the deployed google-oauth-callback URL as the redirect.

The original tab holds a temporary proof in memory. The user confirms the verified email before a link is saved. Requests expire after ten minutes and stale rows are cleared at the next connection start. Disconnect removes the local link. No Google tokens are persisted. This does not sign users into EazN or authorize mailbox or calendar operations. Run node tests/google.mjs and the browser suites with synthetic accounts. Real Google verification requires a designated tester.

## Read-only Google previews

Apply database/007_google_preview.sql after 006. Deploy the callback before the connection function. Each preview requests one additional scope, either gmail.readonly or calendar.events.owned.readonly. Configure these in the Google Auth Platform for designated testers. Only the linked Google subject can complete the request.

The server consumes a temporary ticket before fetching up to five unread inbox previews or the next five primary calendar events over seven days. No send or update operations are included. Google content is rendered as text in settings and excluded from chat and Gemini. Closing the view clears the displayed results. Starting another request replaces the previous one for that user. Unused AES-GCM encrypted tokens become unusable by EazN after ten minutes and expired rows are removed at the next connection start. Google consent can outlast the preview and can be removed in Google account settings. No refresh tokens are saved.

Run node tests/google.mjs and the two Playwright suites. Live testing should use a designated account and verify each permission independently, including the denied access case.

### Inbox filters and commands

Recent includes read and unread inbox mail by default. Users can select Unread, Today, This week, Important or Last week and optionally a sender. The browser calculates local midnight and Monday week boundaries. Gmail supplies the matching page and the server orders those messages by internal date. Default limit is 5, maximum 25. The page warns about further matches when Gmail supplies a next page token.

Recognized inbox commands open the private preview and bypass the chat worker. Try “Show me my latest 10 emails”, “Summarize emails I received today” and “Find emails from David last week”. The local digest counts senders, groups subjects and extracts possible follow-ups from available snippets. It does not analyze full messages. Calendar uses a fresh permission flow. Gmail can reuse the current tab grant as described below. Run node tests/inbox.mjs alongside the Google and UI tests.

### Gmail access for the current tab

The first Gmail preview requires Google approval. The signed-in tab receives an encrypted, time-limited pass after redeeming the one-time request. Its authenticated encryption binds it to the EazN user, Supabase session and specific Google link. Repeated Gmail commands use that pass until Google expiry or one hour, whichever comes first, with a 30-second margin. No offline access or refresh tokens are requested.

Closing a preview clears its contents. End Gmail session, sign-out, reload and tab closure discard the in-memory pass. Discarding the pass does not revoke consent at Google. No browser storage or chat history receives the pass. Calendar access remains single-use. Test with node tests/google.mjs and python tests/ui.py before live testing.

### Optional saved Gmail access and wide reader

Apply database/008_google_saved_mail.sql after 007. The default tab flow is unchanged. Keep Gmail connected explicitly requests offline consent. The callback seals the pending token and the authenticated redemption stores the refresh token encrypted for that user and linked Google identity. Only the backend can read the column. Signed-in requests renew read-only access and verify the subject before fetching previews. Removing saved access clears EazN's copy. Disconnect deletes the link. Google may require fresh consent, especially in Testing. Calendar stays single-use.

The desktop reader places summaries beside messages and mobile stacks them. Gmail supplies snippets, not full bodies. The reader wraps long text and keeps follow-ups intact. Run the Google, inbox, UI and account tests. Live consent must be tested by a designated user.

### Optional saved Calendar access

Apply database/009_google_saved_calendar.sql after 008. Keep Calendar connected requests separate read-only consent for the linked Google identity. Only a signed-in request can use the encrypted Calendar grant. The server verifies the refreshed identity and scope before reading up to 50 primary-calendar events in the selected date range. Removing saved Calendar access leaves Gmail intact. Google may require renewed consent, particularly in Testing.

Use Upcoming events or type “Show my upcoming events” to load a preview on demand. The preview displays the linked address. One-time Calendar previews remain available for users who do not opt in. Event writes are disabled. Test with node tests/google.mjs and python tests/ui.py. Live verification requires the linked Google account.

### Calendar summaries

Choose today, tomorrow, this week, next week or the next seven days. Weeks start on Monday in the device time zone. Try “Summarize my schedule this week” or “Do I have any conflicts tomorrow?” The browser computes busy time and overlaps locally for the returned events. All-day and free events do not count toward busy time. A partial result warning indicates when further events may exist. Run node tests/schedule.mjs to check range boundaries and overlaps.

Deploy google-connection before updating the web client. Older clients retain the five-event default.

### Read-only availability

Ask “When am I free tomorrow?” or “Show my free slots this week”. The browser finds remaining gaps of at least 30 minutes from 9 AM to 5 PM local time each day, including weekends. It checks only the connected primary calendar. Busy all-day entries block a day and free entries leave it available. Partial or invalid busy data suppresses suggestions. No booking or invitation is created.

### Specific calendar answers

Ask “What is my first meeting tomorrow?”, “When is my last meeting this week?”, “Show my first two meetings today” or “How many meetings tomorrow?”. The left panel answers the question and the list contains only requested matches. Counts omit the list. Meetings are timed primary-calendar entries starting within the selected period. All-day entries are excluded. Next skips events already underway. Ties use calendar order and include a notice for a single result. Title searches use event titles, without reading attendee data. If the result page is incomplete, narrow the range before selecting an event.

### Calendar time questions

“Do I have any meeting after 12 noon tomorrow?” returns a direct answer and only matching timed entries. Noon, midday and 12 PM represent the same local time. After and before exclude the boundary. From includes the start, and ranges such as “between noon and 5 PM” exclude the end. Filtering uses meeting start times. Ambiguous hours like “after 4” require clarification.

### Meeting drafts from chat

“Schedule a meeting with David tomorrow at noon for 45 minutes” opens an editable local draft. Supported dates include today, tomorrow, a weekday (next occurrence) and YYYY-MM-DD. Local times default to a 30-minute duration. Check the date, provider and account before saving. Ambiguous times require manual entry. Names remain in the title. EazN neither invites guests nor checks availability in this flow. Review stays local until the user opens the provider link, which contains draft details. Saving happens in Google Calendar or Outlook.

### Confirmed calendar saves

Apply database/010_calendar_create.sql and deploy both Google functions before publishing the site. Preview permissions stay separate. Saving uses a short-lived encrypted grant held in the tab and bound to the signed-in user and session. The user reviews the destination account and event before Confirm & Save. No attendees are added. Retries reuse the Google event ID or Microsoft transaction ID. If a save is uncertain, check the provider before starting a new draft. Disconnecting in this tab discards the local grant. Revoke provider consent separately in account settings.

Google requires calendar.events.owned and the linked Google identity. Microsoft direct saving requires a Web app registration supporting personal and organizational accounts with the existing google-oauth-callback URL, delegated User.Read and Calendars.ReadWrite, and MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Edge Function secrets. Without them, Outlook offers a draft link. Test both with designated accounts. Simulated tests do not establish live provider consent.
