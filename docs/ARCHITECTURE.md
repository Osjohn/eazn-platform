# EazN architecture

## Current hosted chat (release 149+)

The hosted frontend inserts a pending user turn into Supabase. A database trigger dispatches the dedicated Edge Function through pg_net; a minute-level recovery job checks for eligible leases. The function calls Gemini directly, validates the structured answer and preference proposals, and saves through restricted RPCs using the matching lease. No new chats require n8n. The worker has no Gmail or calendar action tools. See [release 150](HOSTED-RELEASE-150.md) for configuration and safety boundaries. The sections below describe the historical n8n prototypes.

## 01 · Private editor development

The n8n Chat Trigger forwards chatInput to the Gemini-backed AI Agent. Postgres Chat Memory uses the connected trigger's session ID and the private conversations table. A new session gets separate history. Twenty interactions is the context window, not a deletion policy. This workflow has no verified app identity. Keep it private.

## 02 · Authenticated chat

```mermaid
sequenceDiagram
    participant UI as Local chat
    participant DB as Supabase
    participant N as n8n
    participant G as Gemini
    UI->>DB: Sign in and insert a prompt
    DB-->>N: Notify on commit with queued flag
    N->>DB: Claim oldest eligible request
    DB-->>N: Lease and scoped context
    N->>G: Request, profile, preferences and recent turns
    G-->>N: Reply
    N->>DB: Save with matching lease
    UI->>DB: Poll for own replies
    DB-->>UI: Return visible turns
```

### Trust boundaries

- Supabase Auth supplies the user ID. Row-level policies compare it with the row owner. Client inserts specify only thread ID and prompt. Clients cannot set the reply or lease.
- The browser holds its access token in memory, loads up to 200 recent turns and polls every five seconds while pending. Signing out clears the local view. Sign in again after expiry. The prototype has no automatic token refresh.
- A Postgres notification carries only a queue flag. A session connection listens on `eazn_turn_ready_v1`. The worker uses two restricted, schema-qualified functions. The role has no direct access to authenticated profile, preference or turn tables. It can process queued work across users, so protect the credential and execution logs.
- The claim function locks one eligible row, skipping locked rows. It returns a lease and bounded context. Both user ID and thread ID scope history. Names and saved preferences persist across that user's threads. The separate public chat_history table is reserved and unused by workflow 02.
- Only the current lease can save a nonblank reply once. The model cannot choose who receives it. Treat retrieved text as untrusted. No email, calendar or financial action tools are connected.

### Planned architecture

A dedicated API if needed, organisation membership, permissions, approval records and validated tool execution remain roadmap items. The hosted static frontend uses Supabase Auth and database APIs. Explicit memory commands complete in PostgreSQL. Other messages wait for a private n8n listener. The same frontend runs locally with sandbox settings. WeWeb and FastAPI are earlier design candidates.
