# EazN · Core AI, authentication and persistent memory

**[Open EazN](https://eazn.com.ng/) · Hosted beta · [Release 150 source notes](docs/HOSTED-RELEASE-150.md)**

The sign-in page is public. EazN workspace access is invite-only in the hosted beta; approved company admins may sponsor employee onboarding. Signup links return to the HTTPS sign-in page. Hosted chat now uses a Supabase Edge Function that calls Gemini directly, with database-backed context, retry and recovery. Neither exported n8n workflow is needed in the hosted app; both remain inactive historical templates.

Users can request an email reset from **Forgot password?** or change their password under **Settings** using their current password. The hosted workspace keeps the login session in the active tab. Reset links use a temporary session.

EazN helps people turn notes into tasks, draft text and ask follow-up questions. A user can save a preferred name or communication style once and start a fresh conversation without carrying over the last conversation's messages.

![Personal workspace with synthetic data](docs/screenshots/conversation.png)

*Offline browser test with a simulated response. [Sign-in screen](docs/screenshots/signin.png) · [Test evidence](docs/VERIFICATION.md)*

## Workspace

Quick Actions is the default workspace; Chat remains available with a saved mode preference. The Action Center has calendar and email tiles. Daily Briefing, Work Queue, Approvals, Activity History and Settings have separate views.

## What works

- **Direct Supabase chat worker** calls Gemini with the current prompt, bounded thread context and preferences; validates structured replies, handles retries, and rechecks account access before saving.
- **Multi-user chat** uses Supabase email authentication and row-level security. The database selects the current user's profile, up to 12 preferences and up to eight earlier exchanges in that thread.
- **Live replies** use an account-specific signal and an authenticated fetch. Animated dots indicate work in progress. Polling covers missed notifications.
- **Memory controls** let a user save, change or forget a preference. Removing one leaves earlier chat messages intact.

- **Work Queue and Daily Briefing** organize tasks, incoming email actions, tracked follow-ups, calendar events, and approvals due. Gmail’s notification counter covers unread mail received today in the device’s timezone.
- **Approvals** support personal and organization queues, reviewer roles, optional deadlines, supplier links and attachments, and admin CSV export.
- **Email and meeting tools** support contextual rule-based Gmail and Outlook draft review, PDF attachments, and confirmed booking on connected accounts with the necessary permissions. Availability in the hosted beta depends on the provider connection and granted permissions.

## Memory commands

Introduce yourself naturally or mention a change in work or writing style. EazN asks before storing inferred changes. Confirm or decline in the same chat within 15 minutes. One proposal per account is pending at a time. Approved changes exclude earlier exchanges from subsequent model context across chats. Transcripts remain visible.

For direct changes, send one command per message. Recognized commands run under the signed-in user’s database permissions and return immediately, without waiting for the model worker.

| Message | Effect |
|---|---|
| `Remember timezone: Africa/Lagos` | Save a labeled preference |
| `Update timezone: UTC` | Replace the saved value |
| `I now prefer brief answers.` | Set communication style |
| `What do you remember about me?` | List saved preferences |
| `Forget my timezone.` | Remove the preference while retaining chat history |

Use labels up to 60 characters and values up to 400. The parser recognizes specific phrases. Use the Memory panel to resolve overlapping labels. A forgotten fact may still appear in recent chat history. Start a new chat to exclude that history.

## Private setup

The current hosted architecture uses the [Supabase chat worker](docs/HOSTED-RELEASE-150.md). Use a fresh sandbox and configure its dedicated server-side Gemini credential. The older n8n workflow steps below are retained only for historical prototype reproduction, not as a current hosted prerequisite. The files here are portable templates and omit live credentials, account IDs, execution data and private URLs.

1. Review [the architecture](docs/ARCHITECTURE.md). Apply [the migration](database/001_private_prototype.sql) once as the sandbox database owner. Then apply [memory commands](database/002_memory_commands.sql) once. Then apply [contextual memory](database/003_contextual_memory.sql), [profile responses](database/004_profile_responses.sql) and [reply signals](database/005_reply_signals.sql) in order. Run [context tests](tests/context.sql), [isolation tests](tests/isolation.sql) and [memory tests](tests/memory.sql) **before** posting messages. Do not apply the baseline over an existing deployment.
2. The migration creates an unprivileged, login-disabled role named `eazn_memory`. Use a secure administrative session to enable LOGIN and set a strong password privately (for example, in psql use `\password eazn_memory` and then `ALTER ROLE eazn_memory LOGIN;`). Keep the password out of SQL history and Git. Use the project's session pooler, database postgres, port 5432, username `eazn_memory.<project-ref>`, required SSL and the provider CA in n8n. Keep certificate validation enabled. Confirm the role's search path resolves `eazn_private.conversations`.
3. Import [01 · editor chat](workflows/eazn-central-ai.json) or [02 · authenticated worker](workflows/eazn-multi-user.json) using n8n's **Import from File**. Bind the restricted Postgres credential on each database node and a Gemini credential on the model. Check model availability. Keep public chat off. See [editor tests](docs/PHASE1-IMPORT-TEST.md).
4. For workflow 02, copy [frontend/index.html](frontend/index.html) to the ignored `frontend/local.html`. Keep realtime.js and the assets directory alongside the HTML. Replace all three occurrences of `project.example.invalid` with the sandbox hostname, preserving HTTPS and WSS schemes. Replace any remaining `https://project.example.invalid` with the sandbox Supabase URL and replace `YOUR_PUBLISHABLE_KEY` with its publishable client key. Never put a service-role key, SMTP password or database password in the frontend.
5. In the frontend directory run `python -m http.server 3000 --bind 127.0.0.1`. Open `http://127.0.0.1:3000/local.html`. Configure that exact sandbox confirmation redirect in Supabase, use a permitted test address, confirm the email and sign in. External confirmation delivery depends on verified SMTP.
6. Save a test preference. Start **Execute workflow** on 02 immediately before sending one test message. Expect a reply after the next refresh. Repeat for each editor test. See [recovery guidance](docs/DECISIONS.md) for missed notifications.

## Review and testing

Run `python tests/check.py` from the repository root. See the release 150 notes for the full offline regression command and sandbox prerequisites. See [verification](docs/VERIFICATION.md) for database and browser checks. Changes go through feature branches and owner review. Keep workflows inactive until separately approved. Use synthetic inputs because execution logs may contain model context.

[Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Engineering decisions](docs/DECISIONS.md) · [Changelog](CHANGELOG.md) · [Agent policy](prompts/central-agent.md)

Developed for the EazN project. No open-source licence has been granted.
