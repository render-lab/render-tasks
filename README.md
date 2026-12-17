# Render Tasks

[TypeScript quickstart](https://render-tasks-website.onrender.com/quickstart/) · [Task catalog](https://render-tasks-website.onrender.com/tasks/) · **[Python repository](https://github.com/render-lab/render-tasks-python)**

**The workflow stdlib.** Namespaced, versioned durable tasks that any [Render Workflow](https://render.com/docs/workflows) can import and call. Turn "write a workflow" into "assemble a workflow."

This checkout contains **47 task packs, 520 tasks, and 21 example workflows**. The packages are available on npm under `@render-lab/*` at `0.x`.

> ⚠️ **Experimental.** This repo is a proof of concept, published for testing rather than production. Task names, inputs, outputs, and behavior can change in any release, so pin exact versions.

<!-- verification:start -->
## TypeScript verification

Hosted verified means every operation passed on Render with a real service. Partially verified means some live checks passed. Unit tested means no live check is recorded. Results may come from earlier versions.

| Coverage | Packs |
| --- | --- |
| Hosted verified (10) | [exa](packages/tasks-exa/README.md), [github](packages/tasks-github/README.md), [gmail](packages/tasks-gmail/README.md), [http](packages/tasks-http/README.md), [llm](packages/tasks-llm/README.md), [notion](packages/tasks-notion/README.md), [render-kv](packages/tasks-render-kv/README.md), [render-postgres](packages/tasks-render-postgres/README.md), [render](packages/tasks-render/README.md), [slack](packages/tasks-slack/README.md) |
| Partially verified (2) | [sanity](packages/tasks-sanity/README.md), [scrape](packages/tasks-scrape/README.md) |
| Unit tested (35) | [agent](packages/tasks-agent/README.md), [braintrust](packages/tasks-braintrust/README.md), [browserbase](packages/tasks-browserbase/README.md), [cloudflare](packages/tasks-cloudflare/README.md), [cloudinary](packages/tasks-cloudinary/README.md), [contentful](packages/tasks-contentful/README.md), [datadog](packages/tasks-datadog/README.md), [discord](packages/tasks-discord/README.md), [e2b](packages/tasks-e2b/README.md), [elevenlabs](packages/tasks-elevenlabs/README.md), [figma](packages/tasks-figma/README.md), [firecrawl](packages/tasks-firecrawl/README.md), [gcal](packages/tasks-gcal/README.md), [gdrive](packages/tasks-gdrive/README.md), [gitlab](packages/tasks-gitlab/README.md), [hubspot](packages/tasks-hubspot/README.md), [intercom](packages/tasks-intercom/README.md), [jira](packages/tasks-jira/README.md), [langsmith](packages/tasks-langsmith/README.md), [launchdarkly](packages/tasks-launchdarkly/README.md), [linear](packages/tasks-linear/README.md), [pagerduty](packages/tasks-pagerduty/README.md), [pinecone](packages/tasks-pinecone/README.md), [posthog](packages/tasks-posthog/README.md), [replicate](packages/tasks-replicate/README.md), [resend](packages/tasks-resend/README.md), [salesforce](packages/tasks-salesforce/README.md), [sentry](packages/tasks-sentry/README.md), [shopify](packages/tasks-shopify/README.md), [snowflake](packages/tasks-snowflake/README.md), [strapi](packages/tasks-strapi/README.md), [stripe](packages/tasks-stripe/README.md), [twilio](packages/tasks-twilio/README.md), [workos](packages/tasks-workos/README.md), [zendesk](packages/tasks-zendesk/README.md) |

[Compare both languages and review connection limits](https://render-tasks-website.onrender.com/status/#verification)
<!-- verification:end -->

## What's in the box

```
render-tasks/
  packages/
    tasks-core/        # shared HTTP client, poll-by-throwing helpers, isRetryable
    media-contract/    # MediaSource / MediaDestination / MediaResult shapes
    triggers/          # HTTP/webhook dispatch server + cron helper

    tasks-llm/  tasks-agent/  tasks-http/  tasks-scrape/          # capability packs
    tasks-render/  tasks-render-postgres/  tasks-render-kv/       # first-party packs
    tasks-github/  tasks-slack/  tasks-stripe/  … (37 more)       # vendor packs
  examples/            # 21 end-to-end workflows composing the packs
  website/             # Astro + Starlight site with the generated task reference
  docs/adr/            # architecture decision records — the "why"
```

The generated catalog on the website lists every task with its input and output types and a link to its source; run `pnpm website:dev` to browse it. [`docs/task-surface-roadmap.md`](docs/task-surface-roadmap.md) carries the argument for what each pack should cover, and [`catalog.md`](catalog.md) is the original backlog that argued for the packs themselves.

Two demos to read first:

- [`examples/issue-triage`](examples/issue-triage) — a cron-triggered agent that pulls open issues, classifies each in parallel with an LLM, labels them, and posts a digest to Slack (github + llm + slack).
- [`examples/deep-research`](examples/deep-research) — a durable research agent that fans out to fetch and summarize sources, then writes a report to Notion (scrape + llm + notion). It **reuses `tasks-llm` untouched** — two workflows, one LLM package.

## The package contract

Every task package follows the same rules (from the [proposal](proposal.md), with the reasoning in [`docs/adr/`](docs/adr/)):

- **`@renderinc/sdk` is a peer dependency** (`^1.0.0`, never a regular dependency), so every task registers into the app's one `TaskRegistry`. Vendor SDKs are regular deps, fully encapsulated inside task functions.
- **Namespaced names** (`llm.classify`, `github.listNewIssues`) — unique strings per workflow service.
- **JSON-serializable DTOs** in and out; never a vendor SDK object across a task boundary.
- **Wrapped task + raw `*Impl`** exported per operation, so you can wrap, re-register the impl under your own name and retry, or eject.
- **Documented env contract** per package (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SLACK_WEBHOOK_URL`, …), read lazily at first use.
- **Vendor-appropriate retry** baked into each task; vendor SDK retries are off so the durable task retry is the single source of truth.

Building a new task pack? [Build a Task Pack](docs/build-a-task-pack.md) puts those rules in implementation order and covers webhook adapters, testing, and the pre-PR checklist. Maintainers release through npm Trusted Publishing, described in [Publishing Packages](docs/publishing-packages.md).

## Quickstart

```bash
# Node.js 22.19 or later and pnpm 10. Render CLI 2.43.0 for local dev.
pnpm install
pnpm -r build      # build the task packages
pnpm -r test       # 1,760 unit tests, no secrets, no network
```

Run the demo locally against the dev task server:

```bash
cp examples/issue-triage/.env.example examples/issue-triage/.env   # fill in ANTHROPIC_API_KEY + TRIAGE_REPO
render workflows dev -- pnpm -C examples/issue-triage dev
# in another terminal:
render workflows tasks list --local                                # 51 registered tasks
render workflows start triage.runTriage --local --input='[{}]'     # config from .env
```

Importing three packs registers all 49 of their tasks, plus `triage.runTriage` and `ping`. With `DRY_RUN=true` (the default) and no `SLACK_WEBHOOK_URL`, the run classifies issues and prints the digest to the console without writing anything back to GitHub.

## Website

The project website explains the package contract and generates its task catalog from package source, so a new task shows up there as soon as it is exported.

```bash
pnpm website:dev
```

Before opening a website pull request, run:

```bash
pnpm website:build
pnpm website:test
```

## Why this proves the idea

`triage.runTriage` is one file ([`src/triage.ts`](examples/issue-triage/src/triage.ts), 118 lines) and the composition is six `ctx.run` calls — the rest is the empty-issue branch, the digest string, and the result shape:

```ts
const issues = await ctx.run(listNewIssues, { repo, limit });                        // chained run
const results = await Promise.all(issues.map((i) => ctx.run(classify, { ... })));    // parallel fan-out
if (!dryRun) await Promise.all(labeled.map((i) => ctx.run(applyLabels, { ... })));   // parallel
const { summary } = await ctx.run(summarize, { text: digest });                      // chained run
await ctx.run(postMessage, { text: summary });                                       // chained run
```

Each `ctx.run` on a package task is a **separate durable run on its own instance**, with that package's retry policy, tracked in the dashboard. `ctx` is the context the SDK passes every task as its first argument. Three namespaces compose in one file, and the parallel `classify` calls fan out into independent chained runs. A plain npm helper library cannot give you that.

## Triggering

A workflow is inert until something starts a run, and Render Workflows has no built-in scheduler or HTTP trigger. [`@render-lab/triggers`](packages/triggers) provides both as ordinary Render services you deploy alongside the workflow:

- **Cron** — `runCron()` dispatches a task on a schedule (a Render cron job).
- **On-demand HTTP** — `createDispatchServer()` (Hono) exposes a bearer-authed `POST /tasks/:task` (async, with a bounded `?wait=1`) plus signed `POST /webhooks/:name` adapters. Provider adapters live in the vendor packs. The issue-triage demo imports `githubAdapter` from `@render-lab/tasks-github/webhooks` and maps `issues.opened` to `triage.runTriage`, closing the loop: open an issue → webhook → triage.

Because the trigger services are ordinary web and cron services (unlike the Workflow itself), they ship as a real [`render.yaml`](render.yaml) Blueprint. Verified locally end-to-end: the dispatch server boots, enforces the bearer token (`401` without it), and a `POST /tasks/ping` runs `ping` on the workflow via the SDK (`202 {runId}` → `output ["pong"]`).

## Success criteria (from the plan)

| Criterion | Status |
| --- | --- |
| Fresh repo → deployed workflow in ~15 min, mostly `install` + ~40 lines of glue | the composition is six `ctx.run` calls; the full `runTriage` is 118 lines, over the ~40 target because of empty-issue handling and the result DTO. Deploy runbook below. |
| Dashboard shows the parallel chained-run graph | via deploy + proof pass below |
| A killed/failed run retries per package policy with no user retry code | retry policies ship in each package; see proof pass |
| `tasks-llm` reused across demos with zero changes | provider-agnostic; every LLM-using example imports it untouched |

## Verified locally

- `pnpm -r test` — 1,760 unit tests across the packs, the trigger layer, and the examples. Impls and adapters are tested with injected fakes: no network, no secrets.
- `render workflows dev` registers every task from every imported pack into one shared registry, which is what proves the `@renderinc/sdk` peer-dependency singleton holds across package boundaries.
- `ping`, `github.listNewIssues` (live, against a public repo, no token), and `slack.postMessage` (console fallback) run to completion on the local task server.

What has actually been run against a real vendor is tracked in [`docs/verification-tracker.md`](docs/verification-tracker.md), and a passing unit test does not count.

## Deploy runbook

Workflows deploy from the Dashboard — Blueprints also support `type: workflow`, and Workflows have no built-in scheduler.

1. Push this repo to GitHub/GitLab/Bitbucket.
2. Render Dashboard → **New > Workflow**, link the repo.
3. **Root Directory:** repo root (leave blank — the pnpm workspace lives here).
   **Build:** `pnpm install && pnpm -r build` (builds all packages and the example)
   **Start:** `node examples/issue-triage/dist/main.js`
4. Add env vars: `ANTHROPIC_API_KEY`, `TRIAGE_REPO`, `GITHUB_TOKEN` (only if `DRY_RUN=false`), optional `SLACK_WEBHOOK_URL`. Keep `DRY_RUN=true` for the first deploy.
5. **Deploy Workflow.** Confirm the tasks appear on the service's Tasks page. Note the workflow slug.
6. **Add the trigger layer** (schedule + on-demand HTTP) with the [`render.yaml`](render.yaml) Blueprint. This Blueprint manages the trigger services. Render Dashboard → **New > Blueprint**, link the repo. It creates the web service (`/healthz`, bearer-authed `POST /tasks/:task`, signed `POST /webhooks/github`) and an hourly cron job. Set `WORKFLOW_SLUG` (from step 5) and `RENDER_API_KEY` in the `issue-triage-triggers` env group. `DISPATCH_TOKEN` is generated, and you can read it from the Dashboard to call the API. Point a GitHub webhook (with `GITHUB_WEBHOOK_SECRET`) at `/webhooks/github` to triage new issues.

## Proof pass

- **Composability:** trigger `triage.runTriage` and open the run in the dashboard — the parallel `llm.classify` subtasks appear as chained runs fanning out from the parent.
- **Durability:** cancel a mid-flight run (`render workflows tasks runs cancel <id>`), or point at a temporarily bad `SLACK_WEBHOOK_URL`; the task retries per its package policy (Slack, for instance: 4 retries, ~1→8s backoff) with zero retry code in the workflow.

## Extending a package task

Three mechanisms, in order of depth (details in the [proposal](proposal.md#extending-and-overriding-pack-tasks)):

1. **Wrap** — chain the package task from your own task and add logic around it. Keeps upgrades.
2. **Reuse the impl** — build your own task around the exported `*Impl`, with your name and your retry. The impls accept injected deps, which is also how the tests run.
3. **Eject** — copy the source (one task per file) into your repo and own it. **Always rename** — never re-register under the package's namespaced name.

## Notes

- Built and verified against **`@renderinc/sdk@1.15.0`**; packs accept any SDK 1.x as the peer. Render Workflows is generally available. These task packs are experimental.
- TypeScript-only for the POC. A generic `invokeRemote` helper for cross-service calls is out of scope, though the trigger layer already dispatches cross-service via the SDK (the `invokeRemote` shape, papered over; see [ADR-0009](docs/adr/0009-trigger-layer.md)).
