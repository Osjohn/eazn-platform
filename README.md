# EazN · Core AI, authentication and persistent memory

**v0.1.0 candidate · Private prototype · No production deployment**

EazN helps people turn notes into tasks, draft text and ask follow-up questions. A user can save a preferred name or communication style once and start a fresh conversation without carrying over the last conversation's messages.

![Private chat and memory controls with synthetic data](docs/screenshots/conversation.png)

*Offline browser test with a simulated response. [Sign-in screen](docs/screenshots/signin.png) · [Test evidence](docs/VERIFICATION.md)*

## What works

- **Editor chat** uses Gemini and PostgreSQL to retain up to 20 interactions in context per session.
- **Multi-user chat** uses Supabase email authentication and row-level security. The database selects the current user's profile, up to 12 preferences and up to eight earlier exchanges in that thread.
- **Automatic replies** were tested with an n8n test listener. Both workflows remain unpublished. A queued message can wait indefinitely when the listener is offline.
- **Memory controls** let a user save, change or forget a preference. Removing one leaves earlier chat messages intact.

The assistant can draft a meeting invitation. It cannot book the meeting or send the invitation. External tools, structured routing, organisation-level permissions and a hosted frontend remain planned.

## Private setup

Use an empty Supabase sandbox and a private n8n project. The files here are portable templates and omit live credentials, account IDs, execution data and private URLs.

1. Review [the architecture](docs/ARCHITECTURE.md). Apply [the migration](database/001_private_prototype.sql) once as the sandbox database owner. Run [isolation tests](tests/isolation.sql) **before** posting messages. Do not apply the baseline over an existing deployment.
2. The migration creates an unprivileged, login-disabled role named `eazn_memory`. Use a secure administrative session to enable LOGIN and set a strong password privately (for example, in psql use `\password eazn_memory` and then `ALTER ROLE eazn_memory LOGIN;`). Keep the password out of SQL history and Git. Use the project's session pooler, database postgres, port 5432, username `eazn_memory.<project-ref>`, required SSL and the provider CA in n8n. Keep certificate validation enabled. Confirm the role's search path resolves `eazn_private.conversations`.
3. Import [01 · editor chat](workflows/eazn-central-ai.json) or [02 · authenticated worker](workflows/eazn-multi-user.json) using n8n's **Import from File**. Bind the restricted Postgres credential on each database node and a Gemini credential on the model. Check model availability. Keep public chat off. See [editor tests](docs/PHASE1-IMPORT-TEST.md).
4. For workflow 02, copy [frontend/index.html](frontend/index.html) to the ignored `frontend/local.html`. Replace **both** instances of `https://project.example.invalid` with the sandbox Supabase URL and replace `YOUR_PUBLISHABLE_KEY` with its publishable client key. Never put a service-role key, SMTP password or database password in the frontend.
5. In the frontend directory run `python -m http.server 3000 --bind 127.0.0.1`. Open `http://127.0.0.1:3000/local.html`. Configure that exact sandbox confirmation redirect in Supabase, use a permitted test address, confirm the email and sign in. External confirmation delivery depends on verified SMTP.
6. Save a test preference. Start **Execute workflow** on 02 immediately before sending one test message. Expect a reply after the next refresh. Repeat for each editor test. See [recovery guidance](docs/DECISIONS.md) for missed notifications.

## Review and testing

Run `python tests/check.py` from the repository root. See [verification](docs/VERIFICATION.md) for database and browser checks. Changes go through feature branches and owner review. Keep workflows inactive until separately approved. Use synthetic inputs because execution logs may contain model context.

[Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Engineering decisions](docs/DECISIONS.md) · [Changelog](CHANGELOG.md) · [Agent policy](prompts/central-agent.md)

Developed for the EazN project. No open-source licence has been granted.
