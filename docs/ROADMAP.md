# MVP roadmap

This table tracks the original repository workstreams. Some workstreams overlap. The next implementation task is structured intent routing.

| Workstream | Evidence today | Remaining acceptance criteria |
|---|---|---|
| 1. Central AI | Private Gemini chat and honest handling of missing integrations | Validate structured intents, ambiguous requests and multi-step plans |
| 2. Productivity | Drafting and task extraction from supplied text | Read-only integrations, write approvals and failure handling |
| 3. Data | PostgreSQL memory, profiles, scoped turns and baseline migration | Retention, audit trail and recovery |
| 4. Interface | Hosted sign-in, signup redirects and memory controls | Password recovery and pending approval views |
| 5. Backend | Postgres event, scoped claim, lease-checked reply | Durable wake-up, retry scheduling, rate limits and monitoring |
| 6. Security | User-level row isolation and restricted database login | Organisation isolation, RBAC, credential rotation and log policy |
| 7. QA and deployment | Hosted signup and repeatable local checks | Pilot review and workflow activation approval |

## Release gates

- [x] Private editor workflow exercised with Gemini.
- [x] Authenticated UI and preference recall exercised across threads.
- [x] Isolation and replay checks exercised with synthetic identities.
- [x] Verify sending domain, branded signup delivery and second-account sign-in.
- [x] Verify HTTPS signup return, hosted sign-in and saved preference retrieval.
- [ ] Test password recovery.
- [ ] Reimport both sanitized templates into an isolated n8n sandbox.
- [ ] Owner review and merge approval.
- [ ] Separate approval before publishing or activating workflows.
