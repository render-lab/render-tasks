# support-to-crm

A demo Render Workflow that turns an Intercom support conversation into a CRM
activity log and a Slack notification, composing four task packages:

```
support.run(input)
  └─ intercom.getConversation   chained run — read the conversation, parts flattened
  └─ llm.summarize              chained run — one-paragraph summary for the CRM log
  └─ hubspot.upsertContact      chained run — find-or-create the contact by email
  └─ hubspot.logActivity        chained run — attach the summary as a NOTE engagement
  └─ slack.postMessage          chained run — notify the team with the summary + contact
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts) — the
composition is a handful of `await`s plus transcript shaping. Every `await` on a package
task is a durable run on its own instance with that package's retry policy, visible in the
dashboard.

**Reuse, proven.** `@render-lab/tasks-llm` is imported and used here **unchanged** —
another composed use alongside `issue-triage`, `deep-research`, and `error-to-linear`. No
LLM glue lives in this example: `llm.summarize` takes the transcript and steering and
returns clean prose. That is the point of the stdlib — assemble, don't rewrite.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/support-to-crm/.env.example examples/support-to-crm/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/support-to-crm dev
# in another terminal:
render workflows tasks list --local
render workflows start support.run --local \
  --input='[{"conversationId":"123456789","email":"jane@acme.com"}]'
render workflows start ping --local --input='[]'   # -> "pong"
```

With no `SLACK_WEBHOOK_URL`, the notification prints to the dev-server console instead of
Slack. `INTERCOM_ACCESS_TOKEN` is required to read the conversation and `HUBSPOT_ACCESS_TOKEN`
to sync the contact + note.

Intercom exposes a contact *id* on a conversation, not an email, so the CRM key
(`SUPPORT_CONTACT_EMAIL` / per-run `email`) is supplied to `hubspot.upsertContact`.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example)
for the full env contract; the key ones:

| Var                     | Default                     | Purpose                                                    |
| ----------------------- | --------------------------- | ---------------------------------------------------------- |
| `INTERCOM_ACCESS_TOKEN` | — (required)                | Auth for `intercom.getConversation` (read lazily).         |
| `HUBSPOT_ACCESS_TOKEN`  | — (required)                | Auth for `hubspot.upsertContact` / `logActivity` (lazy).   |
| `ANTHROPIC_API_KEY`     | — (required)                | Auth for `llm.summarize` (or use the `LLM_*` gateway).      |
| `LLM_MODEL`             | `anthropic/claude-opus-4-8` | Provider-prefixed model for summarization.                 |
| `SUPPORT_CONVERSATION_ID` | — (required)              | Intercom conversation to summarize and sync.               |
| `SUPPORT_CONTACT_EMAIL` | — (required)                | CRM key for the HubSpot contact upsert.                    |
| `SUPPORT_MAX_WORDS`     | `120`                       | Soft target length for the summary.                        |
| `SLACK_WEBHOOK_URL`     | — (optional)                | Unset => notification prints to console.                   |
| `SLACK_CHANNEL`         | `#support`                  | Informational label echoed in the notification.            |

Per-run overrides: `--input='[{"conversationId":"...","email":"jane@acme.com"}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

```bash
pnpm -C examples/support-to-crm test        # Tier 1: composition test, fakes, no network
pnpm -C examples/support-to-crm test:live   # Tier 2: real Intercom + LLM + HubSpot (needs RUN_LIVE=1 + secrets)
```

`test/support.test.ts` wires the package impls (`getConversationImpl` → `summarizeImpl` →
`upsertContactImpl` → `logActivityImpl` → `postMessageImpl`) with fake ports and asserts
the summary is logged against the resolved HubSpot contact and reaches the Slack payload.
`test/support.live.test.ts` is skipped unless `RUN_LIVE=1`; it upserts a real HubSpot
contact and logs a note — point `SUPPORT_CONTACT_EMAIL` at a scratch contact.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo
root [README](../../README.md#deploy-runbook) for the full runbook. In short: **New >
Workflow**, root directory the repo root (this is a pnpm workspace), build
`pnpm install && pnpm -r build`, start `node examples/support-to-crm/dist/main.js`; then a
separate cron job runs `node examples/support-to-crm/dist/cron-trigger.js` on a schedule
(set `SUPPORT_CONVERSATION_ID` + `SUPPORT_CONTACT_EMAIL` for a self-contained cron demo, or
dispatch with per-run input).
