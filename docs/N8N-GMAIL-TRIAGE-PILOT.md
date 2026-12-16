# EazN synthetic Gmail triage in n8n

Import `eazn-gmail-triage-synthetic.json` into a private n8n project. Keep the workflow inactive. **Manual test** sends five invented emails through fixed model-response fixtures by default. It returns the category, reason, suggested draft, review state and expected-category comparison. The workflow has no inbox trigger, email write or send node.

## Optional Gemini check

Configure the disabled **Gemini classification** HTTP node with an n8n Header Auth credential named for the test key. The header name is `x-goog-api-key`. Enable the node only when the credential's project can call the configured model. Only the hard-coded synthetic subjects and excerpts reach this node. The expected labels stay in the test harness. Review `test_passed` on every output. The fixture pass exercises validation and routing. It does not measure model accuracy.

## Optional Supabase check

Apply `database/pilots/n8n_gmail_triage_sandbox.sql` in a disposable Supabase project or branch. Use a dedicated Postgres login configured for TLS in n8n. The only database permissions required by that login for this test are `USAGE` on schema `eazn_mail_pilot` and `EXECUTE` on function `eazn_mail_pilot.record_result(text,text,text,text,text)`. Select that credential in the disabled **Write to isolated Supabase sandbox** node and enable it. Reruns upsert by fixture and provider so mock and Gemini results are separate. The database does not store subjects or excerpts.

The default workflow saves no n8n execution data. Inspect the results in the open editor. Neither enabling the Gemini test nor enabling the database node authorizes connecting a real inbox. Production intake, a real user approval screen, and sending are outside this synthetic workflow.

Run the offline regression checks with `node tests/n8n-gmail-triage.cjs`.
