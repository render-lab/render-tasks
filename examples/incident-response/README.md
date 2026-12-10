# incident-response

A demo Render Workflow that turns fresh Sentry errors into triaged Jira issues, PagerDuty pages, and a single chat digest, composing six task packages:

```
incident.run(input)
  └─ sentry.listNewErrors   chained run — pull recent errors from a Sentry project
  └─ llm.classify (fan-out) chained run per error — pick a severity from a taxonomy
  └─ jira.createIssue       chained run per error — file an issue routed by severity
  └─ pagerduty.trigger      chained run per critical/error — page on-call (dedup on shortId)
  └─ discord.postMessage    chained run — post the digest to a Discord channel
  └─ slack.postMessage      chained run — post the same digest to Slack
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts) — the composition is a listing, a fan-out classify, an issue/page per error, and one digest to both chat surfaces. Every `ctx.run` on a package task is a durable run on its own instance with that package's retry policy, visible in the dashboard.

**Reuse, proven.** `@render-lab/tasks-llm` is imported and used here **unchanged** — `llm.classify` is called with a severity taxonomy and returns clean labels. No LLM glue lives in this example. That is the point of the stdlib: assemble, don't rewrite.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/incident-response/.env.example examples/incident-response/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/incident-response dev
# in another terminal:
render workflows tasks list --local
render workflows start incident.run --local \
  --input='[{"project":"backend","jiraProjectKey":"OPS","discordChannel":"123456789012345678"}]'
render workflows start ping --local --input='[]'   # -> "pong"
```

With no `SLACK_WEBHOOK_URL`, the Slack digest prints to the dev-server console; `SENTRY_AUTH_TOKEN` + `SENTRY_ORG`, `ANTHROPIC_API_KEY`, the `JIRA_*` trio, `PAGERDUTY_ROUTING_KEY`, and `DISCORD_BOT_TOKEN` are required for their respective steps.

## How severity routes

`llm.classify` picks one label from the taxonomy in [`src/config.ts`](src/config.ts) — `critical`, `error`, `warning`, or `info`. The name maps directly to a PagerDuty Events v2 severity. `critical` and `error` page PagerDuty (`shouldPage`); `warning`/`info` only file a Jira issue. The Sentry `shortId` is the PagerDuty **dedup key**, so re-running on the same error correlates onto one incident instead of paging again.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example) for the full env contract; the key ones:

| Var                   | Default      | Purpose                                                    |
| --------------------- | ------------ | --------------------------------------------------------- |
| `SENTRY_AUTH_TOKEN`   | — (required) | Auth for `sentry.listNewErrors` (read lazily).            |
| `SENTRY_ORG`          | — (required) | Sentry org slug (needed to list a project's issues).      |
| `ANTHROPIC_API_KEY`   | — (required) | Auth for `llm.classify` (or use the `LLM_*` gateway).     |
| `JIRA_BASE_URL` / `JIRA_EMAIL` / `JIRA_API_TOKEN` | — (required) | Auth + base URL for `jira.createIssue`. |
| `PAGERDUTY_ROUTING_KEY` | — (required) | Events API v2 key for `pagerduty.trigger`.              |
| `DISCORD_BOT_TOKEN`   | — (required) | Bot token for `discord.postMessage`.                      |
| `SLACK_WEBHOOK_URL`   | — (optional) | Unset => the digest prints to console.                    |
| `INCIDENT_PROJECT`    | — (required) | Sentry project slug to pull errors from.                  |
| `JIRA_PROJECT_KEY`    | — (required) | Jira project issues are filed under (e.g. `OPS`).         |
| `DISCORD_CHANNEL_ID`  | — (required) | Channel the digest is posted to.                          |
| `INCIDENT_MAX_ERRORS` | `10`         | Max errors to triage per run.                             |
| `INCIDENT_QUERY`      | Sentry's default | Sentry search query, e.g. `is:unresolved`.            |
| `SLACK_CHANNEL`       | `#incidents` | Informational label echoed in the Slack digest.           |

Per-run overrides: `--input='[{"project":"backend","jiraProjectKey":"OPS","discordChannel":"...","maxErrors":5}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

```bash
pnpm -C examples/incident-response test        # Tier 1: composition test, fakes, no network
pnpm -C examples/incident-response test:live   # Tier 2: real Sentry + LLM + Jira + PagerDuty (needs RUN_LIVE=1 + secrets)
```

`test/incident.test.ts` wires the package impls (`listNewErrorsImpl` → `classifyImpl` → `createIssueImpl` → `triggerImpl` → `postMessageImpl`) with fake ports and asserts a critical error files a Jira issue, pages PagerDuty with the Sentry `shortId` as the dedup key, and puts the Jira key in the Slack digest. `test/incident.live.test.ts` is skipped unless `RUN_LIVE=1`; it files real Jira issues and may open real PagerDuty incidents — point it at scratch projects/services.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo root [README](../../README.md#deploy-runbook) for the full runbook. In short: **New > Workflow**, root directory the repo root (this is a pnpm workspace), build `pnpm install && pnpm -r build`, start `node examples/incident-response/dist/main.js`; then a separate cron job runs `node examples/incident-response/dist/cron-trigger.js` on a schedule (set `INCIDENT_PROJECT` / `JIRA_PROJECT_KEY` / `DISCORD_CHANNEL_ID` for a self-contained cron demo, or dispatch with per-run input).
