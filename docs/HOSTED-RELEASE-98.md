# EazN hosted release 98

This repository update brings the public source template up to the December 18, 2026 hosted beta. It is not a new production deployment.

- Sign-in and workspace use the glass design, responsive right-side tools, and vertically arranged oval notification tiles. On phones the visuals are above sign-in and the work panel opens from **Tools**.
- Daily Briefing includes individual and team approval queues, with due-today and overdue labels. Team purchase requests support deadlines, supplier links, and one PDF, PNG, or JPEG attachment. Workspace admins can export monthly request history; file contents are not exported.
- Team onboarding includes workspace roles and email notifications for new invitations via an optional server-side sender. A workspace invitation does not create a sign-in or confer account access on its own.
- Gmail drafts use the built-in rules in the hosted inbox path. Gmail notification counts are limited to the local calendar day. This sync does not enable Gemini processing of real inbox messages or add OAuth scopes.

The public frontend retains its sandbox URL and publishable-key placeholders. Provider credentials, live records, owner-only previews and retired pilot tools are excluded. The workspace archive migration includes the schema and access rules but does not replay the hosted pilot-record update. The Google function wrappers retain the existing shared implementation; the live callback entry point is unchanged.

For a fresh sandbox, follow [the setup instructions](../README.md) and apply the relevant versioned migrations in order after the baseline. Set any provider keys separately as server environment secrets. Do not run the full migration chain over an existing installation.

Verification: run `python tests/check.py` and `node --test tests/*.cjs tests/booking-handoff.mjs tests/booking-route.mjs tests/slack-pilot.mjs`. These checks use synthetic data.
