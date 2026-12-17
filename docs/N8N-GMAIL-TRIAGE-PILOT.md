# EazN synthetic Gmail triage in n8n

Import `eazn-gmail-triage-synthetic.json` into a private n8n project. Keep the workflow inactive. **Manual test** sends five invented emails through fixed model-response fixtures by default. It returns the category, reason, suggested draft, review state and expected-category comparison. The workflow has no inbox trigger, email write or send node.

## Optional Gemini check

Configure the disabled **Gemini classification** HTTP node with an n8n Header Auth credential named for the test key. The header name is `x-goog-api-key`. Enable the node only when the credential's project can call the configured model. Only the hard-coded synthetic subjects and excerpts reach this node. The expected labels stay in the test harness. Review `test_passed` on every output. The fixture pass exercises validation and routing. It does not measure model accuracy.

## Optional Supabase check

Apply `database/pilots/n8n_gmail_triage_sandbox.sql` in a disposable Supabase project or branch. Use a dedicated Postgres login configured for TLS in n8n. The only database permissions required by that login for this test are `USAGE` on schema `eazn_mail_pilot` and `EXECUTE` on function `eazn_mail_pilot.record_result(text,text,text,text,text)`. Select that credential in the disabled **Write to isolated Supabase sandbox** node and enable it. Reruns upsert by fixture and provider so mock and Gemini results are separate. The database does not store subjects or excerpts.

The default workflow saves no n8n execution data. Inspect the results in the open editor. Neither enabling the Gemini test nor enabling the database node authorizes connecting a real inbox. Production intake, a real user approval screen, and sending are outside this synthetic workflow.

Run the offline regression checks with `node tests/n8n-gmail-triage.cjs`.

## Gemini live synthetic check

One manual request to Gemini 3.5 Flash-Lite returned five classifications. Four matched the fixture labels. The ambiguous acknowledgement in synthetic-004 was classified as informational instead of review. The prompt now explicitly directs unclear acknowledgements and references to unavailable prior discussions to review. A subsequent single-request retest returned five of five matching labels. The ambiguous case moved to review with needs_review. This small synthetic sample does not establish production accuracy.

The temporary Supabase schema and dedicated login used for the earlier database check were removed after five successful writes. Both external nodes remain disabled in the saved n8n workflow. The live editor uses a saved Google Gemini credential through predefined authentication. The export retains the optional Header Auth setup described above and contains no credentials. Real inbox access and sending remain outside this pilot.

## Offline safety regression

Run `node tests/n8n-gmail-safety.cjs` alongside the existing test. It exercises malformed JSON, truncated responses, unknown and duplicate IDs, invalid categories, empty drafts, oversized responses and non-text parts using invented data. Invalid results go to manual review and cannot enter the approval queue. Non-reply categories discard drafts. These tests make no network calls and do not measure model accuracy.

The exported workflow remains inactive with both external nodes disabled. Import the updated export into a private test workflow when ready. Existing n8n editor copies do not update automatically. No real mailbox, paid API request or database write is needed for these offline checks.
