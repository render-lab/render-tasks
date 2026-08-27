# Render Tasks

**The workflow stdlib.** Namespaced, versioned durable tasks that any [Render Workflow](https://render.com/docs/workflows) can import and call. Turn "write a workflow" into "assemble a workflow."

This repo is the **proof-of-concept** for [proposal.md](proposal.md): official task packages a user installs, imports, and composes into a working durable workflow with far less code than starting from scratch.

## What's in the box

```
render-tasks/
  packages/
    tasks-llm/      # llm.classify, llm.summarize, llm.complete  (provider-agnostic)
    tasks-github/   # github.listNewIssues, github.applyLabels
    tasks-slack/    # slack.postMessage
    tasks-notion/   # notion.queryDatabase, upsertPage, appendBlock, pageToMarkdown
    tasks-scrape/   # scrape.fetch, scrape.extract
    triggers/       # trigger layer: HTTP/webhook dispatch server + cron helper
  examples/
    issue-triage/   # triage demo: github + llm + slack
    deep-research/  # research demo: scrape + llm + notion (reuses tasks-llm)
```

| Package | Tasks | Vendor dep | Docs |
| --- | --- | --- | --- |
| [`@render-lab/tasks-llm`](packages/tasks-llm) | `llm.classify`, `llm.summarize`, `llm.complete` | `@anthropic-ai/sdk`, `openai` | [README](packages/tasks-llm/README.md) |
| [`@render-lab/tasks-github`](packages/tasks-github) | `github.listNewIssues`, `github.applyLabels` | `@octokit/rest` | [README](packages/tasks-github/README.md) |
| [`@render-lab/tasks-slack`](packages/tasks-slack) | `slack.postMessage` | — (`fetch`) | [README](packages/tasks-slack/README.md) |
| [`@render-lab/tasks-notion`](packages/tasks-notion) | `notion.queryDatabase`, `notion.upsertPage`, `notion.appendBlock`, `notion.pageToMarkdown` | `@notionhq/client` | [README](packages/tasks-notion/README.md) |
| [`@render-lab/tasks-scrape`](packages/tasks-scrape) | `scrape.fetch`, `scrape.extract` | — (`fetch`) | [README](packages/tasks-scrape/README.md) |

The demos:
- [`examples/issue-triage`](examples/issue-triage) — a cron-triggered agent that pulls open issues, classifies each in parallel with an LLM, labels them, and posts a digest to Slack (github + llm + slack).
- [`examples/deep-research`](examples/deep-research) — a durable research agent that fans out to fetch + summarize sources and writes a report to Notion (scrape + llm + notion). It **reuses `tasks-llm` untouched** — two workflows, one LLM package.

**Roadmap:** [`catalog.md`](catalog.md) — the full candidate package catalog (~45 packages across dev tools, agent primitives, payments, comms, and data/infra), each tagged brand vs capability with the demo it unlocks and a recommended build order.

## The package contract

Every task package follows the same rules (from the [proposal](proposal.md)):

- **`@renderinc/sdk` is a peer dependency**, pinned exactly, so all tasks register into one shared `TaskRegistry` singleton. Vendor SDKs are regular deps, fully encapsulated inside task functions.
- **Namespaced names** (`llm.classify`, `github.listNewIssues`) — just unique strings per workflow service.
- **JSON-serializable DTOs** in and out; never a vendor SDK object across a task boundary.
- **Wrapped task + raw `*Impl`** exported per operation, so you can wrap, reuse the impl under your own name/retry, or eject.
- **Documented env contract** per package (`ANTHROPIC_API_KEY`, `GITHUB_TOKEN`, `SLACK_WEBHOOK_URL`, …).
- **Vendor-appropriate retry** baked into each task; vendor SDK retries are off so the durable task retry is the single source of truth.

Building a new task pack? Follow [Build a Task Pack](docs/build-a-task-pack.md) for
package structure, implementation steps, webhook adapters, testing, and the pre-PR
checklist.

Maintainers can follow [Publishing Packages](docs/publishing-packages.md) to
release updates through npm Trusted Publishing or bootstrap a new package.

## Quickstart

```bash
# Node.js 22.12 or later and pnpm 10. Render CLI 2.11+ for local dev.
pnpm install
pnpm -r build      # build the task packages
pnpm -r test       # 103 unit tests, no secrets needed
```

Run the demo locally against the dev task server:

```bash
cp examples/issue-triage/.env.example examples/issue-triage/.env   # fill in ANTHROPIC_API_KEY + TRIAGE_REPO
render workflows dev -- pnpm -C examples/issue-triage dev
# in another terminal:
render workflows tasks list --local                                # all 8 tasks
render workflows start triage.runTriage --local --input='[{}]'     # config from .env
```

With `DRY_RUN=true` (default) and no `SLACK_WEBHOOK_URL`, it classifies and prints the digest to the console without writing anything back to GitHub.

## Website

The project website explains the package contract and generates its task catalog
from package source. The task packages aren't published to npm yet, so clone this
repository to run the site locally.

```bash
pnpm website:dev
```

Before opening a website pull request, run:

```bash
pnpm website:build
pnpm website:test
```

## Why this proves the idea

`triage.runTriage` is one small file ([`src/triage.ts`](examples/issue-triage/src/triage.ts)) — the composition is just these `await`s (the rest of the ~90-line task is the empty-issue branch, the digest string, and the result shape):

```ts
const issues = await ctx.run(listNewIssues, { repo, limit });                    // chained run
const results = await Promise.all(issues.map((i) => ctx.run(classify, { ... }))); // parallel fan-out
if (!dryRun) await Promise.all(labeled.map((i) => ctx.run(applyLabels, { ... }))); // parallel
const { summary } = await ctx.run(summarize, { text: digest });                   // chained run
await ctx.run(postMessage, { text: summary });                                     // chained run
```

Each `ctx.run` on a package task is a **separate durable run on its own instance**, with that package's retry policy, tracked in the dashboard. `ctx` is the context the SDK passes your task as its first argument. Three namespaces compose in one file; the parallel `classify` calls fan out into independent chained runs. You can't get that from a plain npm helper library.

## Triggering

A workflow is inert until something starts a run — and Render Workflows have no built-in scheduler or HTTP trigger. [`@render-lab/triggers`](packages/triggers) provides both, as ordinary Render services you deploy alongside the workflow:

- **Cron** — `runCron()` dispatches a task on a schedule (a Render cron job).
- **On-demand HTTP** — `createDispatchServer()` (Hono) exposes a bearer-authed `POST /tasks/:task` (async, with a bounded `?wait=1`) plus signed `POST /webhooks/:name` adapters. Provider adapters live in vendor packs. The issue-triage demo imports `githubAdapter` from `@render-lab/tasks-github/webhooks` and maps `issues.opened` to `triage.runTriage`, closing the loop: open an issue → webhook → triage.

Because the trigger services are ordinary web/cron services (unlike the Workflow itself), they ship as a real [`render.yaml`](render.yaml) Blueprint. Verified locally end-to-end: the dispatch server boots, enforces the bearer token (`401` without it), and a `POST /tasks/ping` runs `ping` on the workflow via the SDK (`202 {runId}` → `output ["pong"]`).

## Success criteria (from the plan)

| Criterion | Status |
| --- | --- |
| Fresh repo → deployed workflow in ~15 min, mostly `install` + ~40 lines of glue | composition is ~6 `await`s; the full `runTriage` is ~90 lines (a bit over the ~40 target — the extra is empty-issue handling + the result DTO). Deploy runbook below. |
| Dashboard shows the parallel chained-run graph | via deploy + proof pass below |
| A killed/failed run retries per package policy with no user retry code | retry policies ship in each package; see proof pass |
| `tasks-llm` reused across demos with zero changes | provider-agnostic; stretch demo reuses it untouched |

## Verified locally

- `pnpm -r test` — 103 unit tests across the five task packs and the trigger layer (impls and adapters tested with injected fakes; no network, no secrets).
- `render workflows dev` registers all **8 tasks** (the 7 package/demo tasks + `ping`) in one shared registry — proving the `@renderinc/sdk` peer-dependency singleton works across every package boundary.
- `ping`, `github.listNewIssues` (live, against a public repo, no token), and `slack.postMessage` (console fallback) run to completion on the local task server.

## Deploy runbook

Workflows deploy from the Dashboard — **Blueprints (`render.yaml`) don't support Workflows yet**, and Workflows have no built-in scheduler.

1. Push this repo to GitHub/GitLab/Bitbucket.
2. Render Dashboard → **New > Workflow**, link the repo.
3. **Root Directory:** repo root (leave blank — the pnpm workspace lives here).
   **Build:** `pnpm install && pnpm -r build` (builds all packages and the example)
   **Start:** `node examples/issue-triage/dist/main.js`
4. Add env vars: `ANTHROPIC_API_KEY`, `TRIAGE_REPO`, `GITHUB_TOKEN` (only if `DRY_RUN=false`), optional `SLACK_WEBHOOK_URL`. Keep `DRY_RUN=true` for the first deploy.
5. **Deploy Workflow.** Confirm the 8 tasks appear on the service's Tasks page. Note the workflow slug.
6. **Add the trigger layer** (schedule + on-demand HTTP) with the [`render.yaml`](render.yaml) Blueprint. The trigger services *are* Blueprint-supported even though the Workflow isn't. Render Dashboard → **New > Blueprint**, link the repo. It creates the web service (`/healthz`, bearer-authed `POST /tasks/:task`, signed `POST /webhooks/github`) and an hourly cron job. Set `WORKFLOW_SLUG` (from step 5) and `RENDER_API_KEY` in the `issue-triage-triggers` env group. `DISPATCH_TOKEN` is generated, and you can read it from the Dashboard to call the API. Point a GitHub webhook (with `GITHUB_WEBHOOK_SECRET`) at `/webhooks/github` to triage new issues.

## Proof pass

- **Composability:** trigger `triage.runTriage` and open the run in the dashboard — the parallel `llm.classify` subtasks appear as chained runs fanning out from the parent.
- **Durability:** cancel a mid-flight run (`render workflows tasks runs cancel <id>`), or point at a temporarily bad `SLACK_WEBHOOK_URL`; the task retries per its package policy (e.g. Slack: 4 retries, ~1→8s backoff) with zero retry code in the workflow.

## Extending a package task

Three mechanisms, in order of depth (details in the [proposal](proposal.md#extending-and-overriding-package-tasks)):

1. **Wrap** — chain the package task from your own task and add logic around it. Keeps upgrades.
2. **Reuse the impl** — build your own task around the exported `*Impl` (with your name, your retry). The impls accept injected deps, which is also how the tests run.
3. **Eject** — copy the source (one task per file) into your repo and own it. **Always rename** — never re-register under the package's namespaced name.

## Notes

- Built and verified against **`@renderinc/sdk@1.0.0`** (pinned exactly). Workflows is in beta; the SDK may introduce breaking changes.
- TypeScript-only for the POC. A generic `tasks-core` / `invokeRemote` helper is out of scope — though the trigger layer already dispatches cross-service via the SDK (the `invokeRemote` shape, papered over; see [ADR-0009](docs/adr/0009-trigger-layer.md)).
