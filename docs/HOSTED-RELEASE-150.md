# EazN hosted releases 149–150

Source checkpoint for the December 23, 2026 hosted beta. Release 149 moved authenticated chat from n8n to Supabase; release 150 improved chat and suggested email replies. This checkpoint does not deploy services or change production records.

## Changes

- A dedicated Supabase Edge Function processes the existing leased queue and calls Gemini directly with bounded, account-scoped context. Database trigger dispatch and minute-level recovery replace the n8n listener. It checks workspace eligibility before generating and before saving replies, validates the answer contract and bounded profile proposals, and retries temporary provider errors up to the existing attempt limit.
- Chat replies follow improved guidance for tone, language, terse follow-ups, revisions and multi-part requests. The model has no external action tools and cannot confirm real-world actions. The user must still approve profile changes.
- Built-in email drafting remains separate from chat AI. Gmail and Outlook suggestions use deterministic rules to address coordinated requests, proposed meeting changes, deadlines and complaints, without confirming unavailable facts. The disabled real-email AI agent and OAuth scopes are unchanged.

## Sandbox setup and security

- Read [release 148](HOSTED-RELEASE-148.md) for the earlier baseline and sandbox prerequisites. Do not apply the baseline or the staged cutover over a live environment. The exported n8n templates are historical only.
- Enable the required Vault, pg_net and pg_cron extensions in an isolated sandbox. Configure the sandbox function URL in the stage migration; it deliberately uses the placeholder `project.example.invalid`. Keep the generated worker token in Vault. Use dedicated Gemini key `EAZN_CHAT_GEMINI_KEY` in Edge Function secrets, never in client code. The optional `EAZN_CHAT_GEMINI_MODEL` selects a valid model for that account. Do not reuse the key for real inbox AI.
- Apply the stage migration after the existing queue, worker functions, and workspace-eligibility function are present. Deploy the chat worker with the provided configuration; gateway JWT verification is disabled because the worker requires its dedicated Vault token, checked by service-role-only RPCs. Keep the worker's service role and token inaccessible to users.
- Run a synthetic connectivity probe using the private dispatch function. Confirm that it succeeds and records the probe time. Apply the cutover migration only after a successful recent probe. The staged worker is otherwise disabled. Recovery intentionally remains conditional on enabled status and eligible jobs.
- The model may have provider usage limits. Real connected inbox data is not shared with the optional AI agent. No actual customer records, API keys, owner identities or hosting secrets are included in this checkpoint.

## Offline verification

```sh
python tests/check.py
node --test tests/*.cjs tests/booking-handoff.mjs tests/booking-route.mjs tests/slack-pilot.mjs tests/mail-brief.mjs tests/meeting-guests.mjs tests/multi-mail-recipients.mjs tests/sent-mail-backend.mjs tests/chat-worker.mjs tests/reply-quality.mjs
```

The chat worker tests mock model and RPC calls. Reply quality fixtures exercise the actual frontend and built-in backend draft implementations with fictional messages. The hosted chat worker was also verified with two fictional conversational test turns. No email, calendar or invitation action is performed by the offline tests.
