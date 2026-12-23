# EazN hosted release 148
This source checkpoint reflects the December 23, 2026 hosted beta (release 148). It does not deploy the app or change production data.

## Highlights
- Independent Quick Actions and Chat interfaces with full-page calendar, email, approvals, history and settings flows. English, French and Spanish cover the initial translated screens and common commands.
- Booking and cancellation with explicit confirmation, real provider Join call links, multi-guest calendar invitations, multi-recipient emails delivered as separate private copies, and per-account action history with subject and recipients. Email summaries use local extractive rules; full-message viewing remains separate.
- Invite-only account access, delegated company onboarding, organization membership, bulk invitations and delivery queue, owner-only platform audit and admin-only workspace audit. Organization queue tiles open status-specific pages with equal desktop widths.
- Google compose review scope is gated for designated review accounts. The AI email agent remains disabled for real messages. General web lookup is not presented as a core Chat feature; Slack remains subject to its configured pilot rollout.

## Sandbox and production differences
- The public frontend preserves sandbox configuration placeholders. Use your own Supabase URL and publishable key, not production values. Never expose a service-role key, mailing API key or model credentials.
- The workspace access migration uses a verified sandbox owner placeholder. Replace `owner@example.invalid` with the verified sandbox owner's email before applying. Real pilot-email seeds and the production enforcement update are not replayed. Verify the approval allowlist, set enforcement for the sandbox, and enable the **Before User Created** hook using `public.eazn_before_user_created` before permitting new signups; keep email confirmation enabled.
- Configure the invitation worker URL for your sandbox in the scheduler migration and configure dedicated server secrets separately. Apply migrations only in a fresh sandbox following the baseline, not over the existing production deployment. The Google compose review accounts table is intentionally empty; no live reviewer identity is included.
- The active Google connection and callback now each have self-contained source. The older shared Google helpers and older tests remain as historical compatibility fixtures, not the deployed function entry points. Production fixture-only endpoints, deployment-only credentials, actual account records, and the private hosting manifest are excluded. This repository is not a database backup.

## Verification
From the repository root:
```sh
python tests/check.py
node --test tests/*.cjs tests/booking-handoff.mjs tests/booking-route.mjs tests/slack-pilot.mjs tests/mail-brief.mjs tests/meeting-guests.mjs tests/multi-mail-recipients.mjs tests/sent-mail-backend.mjs
```
The regression suite uses synthetic records and mocked providers. No invitations, messages, meetings or decisions are sent or changed by these tests.
