# Synthetic follow-up timing QA

Import `workflows/eazn-followup-synthetic.json` as a private, inactive n8n workflow. Run **Manual test**. The Code node evaluates 19 invented scenarios against a fixed UTC clock and returns expected and actual states with a pass flag. Run `node tests/n8n-followup-synthetic.cjs` for the same offline checks.

## Decision rules

A reminder becomes due 48 elapsed hours after a confirmed outgoing message when the user has consented, the message requests an outstanding action, and the recipient has not replied. Drafts, informational messages, completed actions, withdrawn consent and dismissed reminders do not trigger reminders. Unclear signals and invalid timestamps require review. Newer sent messages supersede older ones in the same user's thread. Duplicate messages are suppressed. Simultaneous messages use a deterministic ID tie-breaker.

The test supplies simulated classification and completion signals. It does not establish that Gemini can infer those signals from real correspondence. A production implementation must verify ownership, sent and reply status, consent and current thread state from trusted sources before creating a reminder. Store reminder state idempotently and recheck it before display. A reminder opens a review flow and never sends email automatically.

## Boundaries

This workflow has only a manual trigger and a Code node. It has no credentials, network calls, inbox access, database writes, scheduler or send action. The fixed clock makes boundary tests reproducible. No billing change is required.
