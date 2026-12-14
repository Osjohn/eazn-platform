# EazN Architecture (MVP)

## Mission
EazN helps individuals and organisations ease into daily operations using AI-assisted task coordination, application integrations and human approval.

## Architecture
```mermaid
flowchart TD
  A[WeWeb chat UI] --> B[Authenticated API: FastAPI]
  B --> C[Authorization and validation]
  C --> D[n8n orchestration]
  D --> E[Gemini model]
  D --> F[Approved email/calendar/task tools]
  D --> G[Supabase activity records]
  B --> H[Supabase authentication]
  F --> I[Confirmation and audit]
```

## First milestone
- Chat-triggered, **private** n8n prototype using synthetic prompts.
- Gemini-assisted classification into: information, email, calendar, tasks, documents, or unsupported.
- No external write actions in initial prototype.
- Explicit uncertainty handling: report unavailable integrations instead of implying completion.

## MVP modules
1. AI intent classification and task routing.
2. Gmail reading, drafting, and approved sending.
3. Calendar availability, event proposals, and approved booking.
4. Task tracking and reminders.
5. Document retrieval and summaries.
6. Supabase users, organisations, audit logs and approvals.
7. Web UI and secured API.

## Required security properties
- Authenticate users at API boundary; verify server-side permissions before every external action.
- Restrict each workflow and database query to its organisation and user scope.
- Never trust model output as authorization; never store secrets in repo files.
- Require explicit approval for sending email, invitations, destructive changes and sensitive sharing.
- Protect against prompt injection in emails, files and tool output.
- Add idempotency keys, rate limits, controlled retries, and structured audit logs.
- Keep n8n editor and webhooks private during initial development.

## Release stages
1. Private test using synthetic data.
2. Limited-user pilot with explicit consent.
3. Security assessment and production hardening.
4. Commercial launch only after licensing, privacy and reliability review.

## Status
Planning and scaffolding only. No deployed integrations or validated live executions yet.
