# EazN MVP Roadmap

The 8–12 development-day target is an **estimate**, not a guaranteed delivery schedule or enterprise certification.

| Phase | Goal | Acceptance criteria |
| --- | --- | --- |
| 1. Central AI | Understand instructions and classify tasks | Structured intent output; refuses to fabricate execution |
| 2. Productivity | Email/calendar/tasks/documents | Read-only baseline, approval gates for writes, failure tests |
| 3. Data | Persistent state and history | Scoped records, migrations, audit trail |
| 4. Interface | Branded web dashboard | Authenticated chat, task activity, pending approvals |
| 5. Backend | Validated API and workflows | Input validation, idempotency, integration tests |
| 6. Security | Tenant isolation and RBAC | Negative authorization tests, secret handling checks |
| 7. QA & deployment | Demonstrable MVP | Documented tests, monitoring, private pilot |

## Day 1 definition of done
- [x] Public repository exists.
- [x] Development branch created.
- [ ] Architecture and prompt contracts reviewed.
- [ ] n8n test workflow imported and exercised.
- [ ] Five behavioural test cases pass.
- [ ] Owner approves promotion to main.

## Important
Never commit API keys, tokens, real client records, log dumps or production environment files. Do not activate live webhooks or publish workflows without owner approval.
