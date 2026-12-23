# Engineering decisions

**Current hosted deployment (release 149+)**: Supabase dispatches chat requests directly to Gemini through the authenticated chat worker, using the same leased queue and a minute-level recovery job. The n8n listener and instructions below describe the historical architecture, not the live dependency. See [release 150](HOSTED-RELEASE-150.md).

## Why two workflows?

The editor trigger supplied a session ID without a verified user identity. Sharing one permanent key would risk mixing conversations. Workflow 01 tests session memory. Workflow 02 establishes identity through Supabase Auth and uses explicit saved preferences for personalization across chats.

## Model selection and safe failure

A listed Flash model returned 404 for the project. Another returned repeated 503 responses. The tested configuration used Gemini 3.5 Flash Lite with temperature 0.2. Check the model list for your own account and rerun the behavioural tests after any change. A failed model call is never evidence that an external task completed.

## Database access

The initial TLS check failed. Supplying the provider root CA fixed it without disabling certificate validation. The application role can create objects only in its private application schema under the intended sandbox permissions. The worker functions live separately, use an empty search path and qualify database objects. Never grant this role to a browser client.

## Event delivery and recovery

The app inserts one pending request per account under normal conditions. A database trigger signals n8n without sending chat content over the notification channel. The notification is transient. If the editor listener times out, the row remains in the queue.

For an isolated sandbox, check for a pending row and start the listener. An authorized operator can then issue this wake-up without duplicating the user's prompt.

```sql
select pg_notify('eazn_turn_ready_v1', '{"queued":true}')
where exists (
  select 1 from public.eazn_turns
  where reply is null and attempts < 3
    and (claimed_at is null or claimed_at < now() - interval '5 minutes')
);
```

One wake-up processes at most one eligible row. An expired lease can be reclaimed on a later wake-up, up to three attempts. The third claim releases the pending index slot. No periodic recovery job exists. A stale lease cannot overwrite a later reply, but repeated model calls can still incur cost.

## Email and domain

A locally configured redirect could fail after email confirmation succeeded. Check confirmation and sign-in separately. The private setup used a verified database connection and added DKIM plus two sending aliases for Resend. DNS publication alone does not prove email delivery. A second mailbox received a branded signup message through the verified sending domain and the account signed in. The hosted beta now uses `https://eazn.com.ng` as the Supabase Site URL. The signup request relies on this default. Keep localhost confined to separate sandbox projects.

The frontend clears the query and fragment from browser history, displays a callback message and asks the user to sign in. The message alone does not establish authentication. Supabase verifies the credentials before the workspace opens. Password recovery remains untested.
