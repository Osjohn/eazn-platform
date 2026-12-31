# Changelog

## Hosted releases 151–153 source sync

- Added workspace-delegated tasks, submission and manager review, assignment-scoped permissions and timestamped history.
- Added manager approval/denial of waiting questions and role-specific Assign Task / Assigned Task labels.
- Replaced Work Queue with My To-Do, a private list of manually created tasks and deliberately saved Gmail/Outlook emails. Reopens the exact message using an account-bound encrypted reference rather than storing its body.
- Preserved Google OAuth scopes, existing tasks and confirmation rules.

## Hosted releases 149–150 source sync

- Replaced n8n-dependent authenticated chat with a dedicated Supabase Edge Function calling Gemini directly; bounded thread context, token-authenticated worker, leases, retries and scheduled recovery.
- Improved chat response guidance and built-in Gmail/Outlook reply suggestions for multi-part requests, proposed meeting changes, deadlines, complaints and acknowledgements.
- Kept real-email Gemini processing disabled and Google OAuth scopes unchanged; updated privacy disclosures and added synthetic regression tests.

## Hosted release 148 source sync

- Quick Actions and Chat, full-page views and settings tiles, language choices, refresh-safe navigation, calendar and email actions, private multi-recipient sends, and activity history.
- Invite-only company onboarding, bulk invitations, role-scoped audit history and dedicated organization queue pages for Pending, Approved, Declined and All Statuses.
- Google OAuth review gates and owner-controlled AI drafting with real-message AI processing still disabled.
- Synced portable frontend, production function sources, and migrations with sandbox placeholders instead of live credentials or account records.

## Hosted release 98 source sync

- Updated the signed-in workspace and sign-in page, including the right-side work tools, glass styling and adaptive oval notification tiles.
- Synced Work Queue, Daily Briefing, team approvals, attachments, reminders, membership invitations and monthly CSV exports.
- Synced the active rule-based Gmail drafting and notification handlers. Public source omits live configuration and any real records.

## 15 December 2026

- Added email recovery, password changes with current-password verification and opt-in persistent sessions. Added offline browser tests for account management.

## Hosted chat milestone

- Activated the multi-user worker and verified automatic responses. The separate editor workflow remains private.
- Added conversational profile review, same-chat approval and removal with context reset.
- Added account-scoped reply signals, animated waiting feedback and polling recovery. The bundled Realtime client is @supabase/realtime-js 2.120.0.

## Unreleased · 14 December 2026

- Hosted the beta at [eazn.com.ng](https://eazn.com.ng/) and changed the default signup return address from localhost to HTTPS.
- Added signup confirmation and expired-link messages, URL cleanup and offline browser tests. Verified hosted sign-in, saved memory retrieval and a new account confirmation.

- Added explicit chat commands for saving, updating, listing and removing personal preferences. The interface refreshes the Memory panel after sending.
- Verified branded signup delivery, second-account sign-in and separate recall across two accounts.
- Added transactional tests for command handling and account isolation.

## v0.1.0 candidate · 14 December 2026

1. Established the private Chat Trigger, AI Agent and Gemini prototype. Tested identity, task extraction and handling of unavailable tools.
2. Replaced temporary session memory with Postgres Chat Memory, a restricted credential and CA-verified TLS.
3. Added Supabase sign-in, saved preferences, user-specific conversations and a local HTML interface.
4. Added a separate multi-user worker. Replaced its manual trigger with a Postgres channel listener and verified a synthetic reply through the queue.
5. Tested a real sign-in, recovered a missed notification and verified preference recall in a fresh conversation.
6. Registered the project domain and configured the sending DNS records. SMTP delivery verification is outstanding.

This candidate documents private development. No release tag, hosted application or production workflow activation is included.
