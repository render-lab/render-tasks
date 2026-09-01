# deep-research

A durable **deep-research agent** as a Render Workflow — and the proof that a task
package is reusable across demos. It composes three packages:

```ts
const fetched   = await Promise.all(urls.map((url) => ctx.run(fetchUrl, { url })));      // scrape.fetch  (fan-out)
const extracted = await Promise.all(ok.map((p) => ctx.run(extractContent, { html }))); // scrape.extract (fan-out)
const summaries = await Promise.all(sources.map((s) => ctx.run(summarize, { ... })));   // llm.summarize (fan-out)
const { text: report } = await ctx.run(complete, { system, prompt });                   // llm.complete
await ctx.run(upsertPage, { databaseId, title: `Research: ${topic}`, markdown: report });// notion.upsertPage
```

Each `ctx.run` on a package task is a **separate durable run on its own instance**, with
that package's retry policy, tracked in the dashboard. The fetch → extract → summarize
stages **fan out** across sources, so a run shows one parent with N independent chained
runs per stage.

## Why it matters

This demo **reuses `@render-lab/tasks-llm` with zero changes** from the issue-triage demo
— same `summarize` / `complete`. Two very different workflows, one LLM package. That's the
composability claim from the [proposal](../../proposal.md) on a single slide: *assemble a
workflow, don't write one.*

## Run it locally

```bash
cp examples/deep-research/.env.example examples/deep-research/.env   # set ANTHROPIC_API_KEY + RESEARCH_TOPIC/URLS
render workflows dev -- pnpm -C examples/deep-research dev
# in another terminal:
render workflows tasks list --local                                  # scrape.*, llm.*, notion.*, research.*, ping
render workflows start research.runResearch --local --input='[{}]'   # config from .env
```

With `DRY_RUN=true` (default) and no `NOTION_DATABASE_ID`, it fetches, summarizes, and
synthesizes the report, then **prints it to the console** — no Notion setup needed. Set
`DRY_RUN=false` + `NOTION_TOKEN` + `NOTION_DATABASE_ID` (integration shared with the
database) and the same code writes the report into Notion, upserting by title so re-runs
update the page instead of duplicating it.

## Configuration

| Variable               | Required            | Purpose                                              |
| ---------------------- | ------------------- | ---------------------------------------------------- |
| `ANTHROPIC_API_KEY`    | yes (or LLM gateway)| Model for `llm.summarize` / `llm.complete`.          |
| `RESEARCH_TOPIC`       | yes                 | What to research; also the Notion page title.        |
| `RESEARCH_URLS`        | yes                 | Comma/newline-separated source URLs.                 |
| `RESEARCH_MAX_SOURCES` | no (default 8)      | Cap on URLs read per run.                            |
| `NOTION_TOKEN`         | when `DRY_RUN=false`| Notion integration token.                            |
| `NOTION_DATABASE_ID`   | when `DRY_RUN=false`| Database the report is written into.                 |
| `DRY_RUN`              | no (default `true`) | `true` prints the report; `false` writes to Notion.  |

## Deploy & schedule

Deploy like the [issue-triage runbook](../../README.md#deploy-runbook) (Dashboard → New →
Workflow, start `node examples/deep-research/dist/main.js`). To run it on a schedule, use
the [`@render-lab/triggers`](../../packages/triggers) cron entry point (`node
dist/cron-trigger.js`, `CRON_TASK=research.runResearch`) — the same trigger layer the
issue-triage demo uses.
