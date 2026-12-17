# Synthetic follow-up intent QA

Import `workflows/eazn-followup-intent-synthetic.json` into a private n8n workflow and run **Manual test**. The 16 fictional outgoing messages cover explicit and indirect requests, acknowledgements, sender-only work, conditional requests, missing context and instructions embedded in email text.

The default run uses simulated model outputs. It verifies routing and validation only. It does not measure Gemini's ability to understand the wording. The optional Gemini node is disabled and has no credentials. Enabling it would make an external API request and requires a separate decision about billing and data handling.

A follow-up intent only requests a subsequent check of confirmed send status, consent, outstanding action, replies and the 48-hour threshold. Ambiguous results go to manual review. No node sends email or creates a reminder.

Run `node tests/n8n-followup-intent-synthetic.cjs` for offline regression checks, including malformed and duplicate model results. The timing checks are in the separate follow-up timing QA workflow.
