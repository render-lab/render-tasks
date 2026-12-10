# issue-triage

A demo Render Workflow that composes three task packages into a GitHub issue triage agent:

```
triage.runTriage(input)
  └─ github.listNewIssues         chained run
  └─ Promise.all(llm.classify)    parallel fan-out — one chained run per issue
  └─ github.applyLabels           parallel (skipped in dry-run)
  └─ llm.summarize                chained run — builds the digest
  └─ slack.postMessage            chained run — posts the digest
```

The whole workflow lives in one small file, [`src/triage.ts`](src/triage.ts) — the composition is a handful of `await`s (the rest is the empty-issue branch and result shaping). Every `ctx.run` on a package task is a durable run on its own instance with that package's retry policy, visible in the dashboard.

## Run it locally

```bash
pnpm install
pnpm -r build                      # build the task packages the example imports
cp examples/issue-triage/.env.example examples/issue-triage/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/issue-triage dev
# in another terminal:
render workflows tasks list --local                                # shows all 51 registered tasks
render workflows start triage.runTriage --local --input='[{}]'     # config from .env
render workflows start ping --local --input='[]'                   # -> "pong"
```

With `DRY_RUN=true` (the default) and no `SLACK_WEBHOOK_URL`, it classifies issues and prints the digest to the dev-server console without writing anything back to GitHub.

## Configuration

Config resolves per-run overrides → environment → defaults. See [`.env.example`](.env.example) for the full env contract; the key ones:

| Var             | Default                    | Purpose                                            |
| --------------- | -------------------------- | -------------------------------------------------- |
| `TRIAGE_REPO`   | — (required)               | `owner/name` to triage.                            |
| `DRY_RUN`       | `true`                     | `false` writes labels back to GitHub.              |
| `LLM_MODEL`     | `anthropic/claude-opus-4-8`| Provider-prefixed model for classify/summarize.    |
| `SLACK_CHANNEL` | `#triage`                  | Informational label for the digest.                |

Per-run overrides: `--input='[{"repo":"acme/api","dryRun":false,"maxIssues":10}]'`.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec). See the repo root [README](../../README.md#deploy-runbook) for the full deploy + cron + proof runbook. In short: **New > Workflow**, root directory the repo root (this is a pnpm workspace), build `pnpm install && pnpm -r build`, start `node examples/issue-triage/dist/main.js`; then a separate cron job runs `node examples/issue-triage/dist/cron-trigger.js` on a schedule.
