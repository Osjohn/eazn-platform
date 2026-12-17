# Synthetic follow-up end-to-end QA

The private manual workflow combines simulated intent validation with the 48-hour timing rules. It covers 14 fictional cases including indirect requests, missing context, replies, completed work, consent withdrawal and drafts.

Run `node tests/n8n-followup-e2e-synthetic.cjs` for offline regression checks. Import the workflow JSON into n8n and run **Manual test** to inspect expected and actual states.

The classifier outputs are simulated. This test checks the pipeline, not model accuracy. There are no external nodes, credentials, inbox reads, database writes, scheduled jobs or sends. A production integration still requires trusted ownership, message status and consent checks, durable deduplication, and a review interface.
