# error-to-linear

A demo Render Workflow that turns a raw error into a triaged Linear issue and a Slack alert, composing three task packages:

```
errorToLinear.run(input)
  └─ llm.classify         chained run — categorize the error against a taxonomy
  └─ linear.createIssue   chained run — file an issue, priority routed by category
  └─ slack.postMessage    chained run — alert Slack with a link to the issue
```

The whole workflow lives in one small file, [`src/triage.ts`](src/triage.ts) — the composition is three `await`s plus title/description shaping. Every `ctx.run` on a package task is a durable run on its own instance with that package's retry policy, visible in the dashboard.

**Reuse, proven.** `@render-lab/tasks-llm` is imported and used here **unchanged** — this is its third composed use (after `issue-triage` and `deep-research`). No LLM glue lives in this example: `llm.classify` is called with a category taxonomy and returns clean labels. That is the point of the stdlib — assemble, don't rewrite.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/error-to-linear/.env.example examples/error-to-linear/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/error-to-linear dev
# in another terminal:
render workflows tasks list --local
render workflows start errorToLinear.run --local \
  --input='[{"errorText":"TypeError: cannot read id of undefined","service":"checkout-api"}]'
render workflows start ping --local --input='[]'   # -> "pong"
```

With no `SLACK_WEBHOOK_URL`, the alert prints to the dev-server console instead of Slack; `LINEAR_API_KEY` + `LINEAR_TEAM_ID` are required to file the issue.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example) for the full env contract; the key ones:

| Var               | Default                     | Purpose                                              |
| ----------------- | --------------------------- | ---------------------------------------------------- |
| `LINEAR_API_KEY`  | — (required)                | Auth for `linear.createIssue` (read lazily).         |
| `LINEAR_TEAM_ID`  | — (required)                | Linear team the issue is filed into.                 |
| `ANTHROPIC_API_KEY` | — (required)              | Auth for `llm.classify` (or use the `LLM_*` gateway).|
| `LLM_MODEL`       | `anthropic/claude-opus-4-8` | Provider-prefixed model for classification.          |
| `SLACK_WEBHOOK_URL` | — (optional)              | Unset => alert prints to console.                    |
| `SLACK_CHANNEL`   | `#alerts`                   | Informational label echoed in the alert.             |

Categories are mapped to a Linear priority: `security`/`data-loss` → urgent, `crash` → high, `performance`/`regression` → medium, anything else → low.

Per-run overrides: `--input='[{"errorText":"...","service":"api","teamId":"team_x"}]'`.

## Tests

Two tiers (see [ADR-0010](../../docs/adr/0010-two-tier-testing.md)):

```bash
pnpm -C examples/error-to-linear test        # Tier 1: composition test, fakes, no network
pnpm -C examples/error-to-linear test:live   # Tier 2: real LLM + Linear (needs RUN_LIVE=1 + secrets)
```

`test/triage.test.ts` wires the package impls (`classifyImpl` → `createIssueImpl` → `postMessageImpl`) with fake ports and asserts the issue url reaches the Slack payload. `test/triage.live.test.ts` is skipped unless `RUN_LIVE=1` and files a real issue in `LINEAR_TEAM_ID` — point it at a scratch team.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo root [README](../../README.md#deploy-runbook) for the full runbook. In short: **New > Workflow**, root directory the repo root (this is a pnpm workspace), build `pnpm install && pnpm -r build`, start `node examples/error-to-linear/dist/main.js`; then a separate cron job runs `node examples/error-to-linear/dist/cron-trigger.js` on a schedule (set `ERROR_TEXT` for a self-contained cron demo, or dispatch with per-run input).
