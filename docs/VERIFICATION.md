# Verification ledger · v0.1.0 candidate

## Account management · 15 December 2026

The project owner confirmed that a reset email arrived from `noreply@eazn.com.ng`, the reset worked, a remembered session survived a browser restart, and a password change in settings allowed sign-in with the new password.

Run `python tests/accounts.py` and `python tests/ui.py` from the repository root with Playwright 1.48+ and Chromium. These tests intercept network requests and use synthetic credentials at desktop and mobile widths. They cover recovery, expired links, rejected current passwords, session persistence, sign-out, chat and memory. They send no email.

## Observed private runs

| Scenario | Result | Boundary |
|---|---|---|
| Identity and task extraction | Returned both assignees and deadlines | Supplied notes only |
| Meeting and email request | Reported unavailable tools and offered a draft | No external action |
| Editor memory | Recalled a synthetic fact in session and returned UNKNOWN in a new session | Six stored messages across two sessions |
| Two synthetic accounts sharing a thread identifier | Both returned their own saved nickname | Synthetic database users, not two mailbox signups |
| Empty queue | No model request | Manual predecessor to the event worker |
| Automatic trigger | One authenticated test insert produced one saved reply | Temporary listener |
| First real signup | Confirmation and sign-in succeeded despite a localhost redirect error | One real account |
| Listener timeout | Queued request was recovered with a fresh notification | One saved answer without resubmission |
| New conversation | Recalled the preferred name and language style and gave an accessible explanation | Explicit saved preferences, not automatic fact extraction |

## Memory milestone

| Scenario | Observed result |
|---|---|
| Second mailbox | Received a branded confirmation email and signed in |
| Two accounts in separate new conversations | Each recalled its own preferences without surfacing the other account’s details in those replies |
| Explicit commands | A saved profession persisted across chats. Updating communication style preserved the profession without adding another style entry |
| Deletion | A temporary preference was saved and removed. Both original preferences remained |
| Transactional checks | Save, update, recall and removal passed in a rolled-back database transaction. Local fixtures also tested cross-account deletion and combined labels |

## Hosted beta · 14 December 2026

| Check | Evidence |
|---|---|
| HTTPS | Hosting provider reported active domain and certificate. The sign-in page loaded at [eazn.com.ng](https://eazn.com.ng/). |
| Signup return | Supabase retained the HTTPS Site URL after reload. A tester followed a fresh confirmation email to the domain and Supabase recorded a newly confirmed account. |
| Existing account | Supabase recorded a recent sign-in. The tester reported successful recall on the hosted page. |
| Callback handling | Synthetic success and expired-link cases displayed different messages and cleared callback parameters. Neither opened a signed-in session. |

No password recovery test or always-on AI worker is included. The historical localhost error above predates the hosted configuration.

## Reproduce the offline checks

Run from the repository root. Use a disposable Python environment for the optional browser dependencies.

```sh
python tests/check.py
python -m pip install playwright
python -m playwright install chromium
python tests/ui.py
```

The first script checks tracked files for common credential patterns, documentation links, inactive workflows, connection topology and SQL parameter binding. It supplements the existing repository safety workflow. It cannot detect every secret.

The browser test intercepts requests with fixtures. Set CHROMIUM_PATH to an installed Chromium executable if necessary. Set CAPTURE=1 to regenerate [sign-in](screenshots/signin.png) and [conversation](screenshots/conversation.png) screenshots. These images show synthetic UI states. They contain no private dashboard captures or live transcripts.

## Database checks

For a disposable local run with Node.js 20 or later, use the following commands in a clean checkout.

```sh
npm install --no-save --no-package-lock @electric-sql/pglite@0.3.14
node tests/database.mjs
```

Apply [the baseline](../database/001_private_prototype.sql) and then [memory commands](../database/002_memory_commands.sql) to a new Supabase sandbox. Run [memory tests](../tests/memory.sql) in that empty sandbox. Run [the transactional suite](../tests/isolation.sql) as the database owner in a dedicated SQL session. It requires an empty queue, creates two fixtures, checks read and delete isolation, preference scope, pending uniqueness, rejected blank replies, replay protection and fresh-thread behavior, then rolls back. Roll back manually if the client aborts on error.

The candidate passed on disposable PGlite PostgreSQL with simulated Supabase roles and auth.uid(). This covers SQL behavior. It does not test production Auth, the pooler or live email delivery. The checked-in workflows are sanitized reconstructions. Complete a fresh n8n import and [behavioural run](PHASE1-IMPORT-TEST.md) before release.

## Next live test

With two independently confirmed test accounts, save distinct communication styles. Start a test listener for each submission. Ask both accounts the same question in new chats. Require distinct matching preferences, no cross-account history and no fabricated external action. Test a forgotten preference in a new thread so the original conversation cannot supply the answer.
