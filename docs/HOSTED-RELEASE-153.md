# EazN hosted releases 151–153

Source checkpoint for the December 31, 2026 hosted beta. This source sync does not redeploy the site or change production records. See [release 150](HOSTED-RELEASE-150.md) for the Supabase Chat migration and previous sandbox instructions.

## Changes

- Workspace administrators can delegate tasks to active members, set deadlines and review their submitted work. The current assignee can start, wait, submit and see the assigning administrator’s decision. Reassigning/cancelling/removing a member terminates the prior assignee’s access. Authorization is enforced on the backend with the signed-in identity, active membership, role and task revision. The assigned work grants no access to the administrator’s connected providers.
- Managers can approve or deny an employee’s waiting question with instructions. The task returns to In progress; the answer remains visible to the employee and is recorded in the assigning manager’s history. A clarification decision is not approval of the completed work and does not trigger external actions. The navigation labels are Assign Task for workspace administrators and Assigned Task for employees.
- My To-Do replaces the automatic email-actions section with a single account-private task list. It supports manual tasks and intentionally saved emails from Gmail and Outlook. The detail page retrieves the original message using a sealed reference bound to the EazN account and connected provider subject, not a stored body, credential or AI prompt. The original connection is still required. Legacy Gmail tasks without a bookmark retain their original mailbox link. No new OAuth scope is requested. The optional real-email AI agent remains off.
- Source includes migrations in deployment order and rollback-only tests with fictional IDs and .invalid addresses. Apply only in an isolated sandbox with the previous baseline and migrations. Do not run fixtures against real customer work or deploy these migrations twice.

## Verification

```sh
python tests/check.py
node --test tests/*.cjs tests/booking-handoff.mjs tests/booking-route.mjs tests/slack-pilot.mjs tests/mail-brief.mjs tests/meeting-guests.mjs tests/multi-mail-recipients.mjs tests/sent-mail-backend.mjs tests/chat-worker.mjs tests/reply-quality.mjs
```

Database regression scripts: `supabase/tests/team_work_transaction.sql`, `supabase/tests/team_work_clarification_transaction.sql`, and `supabase/tests/personal_todo_transaction.sql`. Each runs in a transaction and rolls back fictional records. The tests verify task permissions, stale revisions, removal, clarification decisions and private task isolation. Provider tests mock Gmail and Microsoft Graph responses; the hosted deployment and fictional browser flows were verified without sending mail or modifying real tasks. No credentials or actual customer data are included.
