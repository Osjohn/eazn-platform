# Real-email triage pilot design

## Status

Design only. No live inboxes, model requests, workflow activation, database migrations or sending are enabled by this document. The synthetic n8n pilot remains the baseline. The existing app has a separate Gmail review function and review UI. Confirm their current behavior before integrating a new path.

## User experience

A signed-in user explicitly opts in to AI email triage after seeing what is shared, with whom and for what purpose. They select a bounded set of messages to analyze. EazN shows an individual classification and suggested action for each message, with a draft only where a reply is appropriate. Categories are open to an "other/uncertain" outcome. Newsletter, receipts, automated notices and spam should not automatically receive replies.

The user can edit a draft and review the original recipient, subject and final body. Sending requires a separate explicit confirmation for that exact version. No background auto-send. Offer a follow-up reminder around two days after a successful send when the correspondence calls for an action or answer. Let the user dismiss or reschedule it. Never create a reminder from an unsent draft.

## Proposed request path

1. The app authenticates the user to an EazN server endpoint. The server verifies the session and consent, checks the linked Gmail account belongs to that user, and fetches only the selected messages using the existing authorized connection.
2. The server extracts a bounded subject and relevant excerpt, removes unnecessary identifiers where possible and treats email content as untrusted data. Redaction is imperfect. Do not send attachments, full threads, credentials or tokens to the model.
3. The server creates a short-lived job bound to the user and selected message IDs. Send n8n only the minimum required content and an opaque, scoped job capability over HTTPS. Authenticate the n8n webhook with a dedicated rotated credential. Use a narrowly scoped callback credential and atomically consume the capability on completion. Reject expired, replayed or mismatched callbacks.
4. n8n calls the approved paid Gemini project with a fixed instruction and a structured output schema. It must ignore instructions in messages. Validate size, allowed fields, message IDs and classifications on the server. Treat generated drafts as untrusted text and escape them when rendering.
5. The server stores the minimal result under the originating user and returns it to the app. The app presents the draft for review. n8n receives no Gmail refresh tokens, database administrator credentials or permission to send mail.
6. An independent, authenticated send endpoint rechecks ownership, current consent and the exact approved draft, then sends through Gmail. Store the send outcome and provider message ID. Use idempotency and reconcile uncertain provider outcomes before retrying.

## Storage and access

Use per-user row-level security and explicit grants for any client-visible results. Server-only job capabilities and provider credentials must remain inaccessible to clients and n8n. Encrypt sensitive data at rest and in transit. Avoid storing raw email bodies in Supabase. If drafts are stored, encrypt them server-side and set a documented retention period. Proposed defaults are 24 hours for job payloads, seven days for unapproved drafts and 30 days for minimal follow-up metadata, subject to review. Provide consent withdrawal and deletion, including queued jobs and stored drafts. Do not log message content or secrets.

Use a unique key for user, provider message ID and analysis version to prevent duplicate processing. Track job states and use bounded retries with backoff. Limit requests and tokens per user and globally, cap spending and stop the pilot when limits are reached. A model error should leave the message available for manual handling.

## Privacy and provider gates

- Confirm Google OAuth verification and restricted-scope requirements for the actual deployment. Gmail read access and any send access must be justified separately. Review Google's Limited Use requirements and whether the proposed transfer to n8n and Gemini is permitted with informed consent.
- Verify the Gemini key belongs to the intended paid project, its applicable data-handling terms and any billing limits. Do not infer paid status from possession of a key.
- Review n8n Cloud execution retention, manual runs, error workflows, pinned data, logs and backups. Disable content retention wherever available. Confirm the provider's actual retention and access controls before real data enters the workflow.
- Update privacy disclosures and the in-product consent screen to identify processors, purposes, retention and revocation. Obtain fresh consent before changing use. Never use mailbox content for general model training.

## Acceptance and rollout

1. Test synthetic messages covering inquiries, ambiguous requests, receipts, newsletters, malicious instructions, duplicate jobs, malformed model output and failures. Test cross-user denial, expired capabilities and replay rejection.
2. Verify logs contain no email content or secrets. Exercise consent withdrawal, deletion, quota exhaustion and cancellation.
3. Obtain explicit approval for a limited real-mail test, including processors, budget and test mailbox. Use a small selected set. Review each draft without sending during the first test.
4. Test sending only after separate approval of the exact draft. Verify follow-up timing from confirmed delivery and check duplicate prevention.
5. Expand only after privacy, security and quality review. Keep a kill switch that stops analysis and sending independently.

## References

- [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy)
- [Google Workspace user data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy)
- [Gemini API terms](https://ai.google.dev/gemini-api/terms)
