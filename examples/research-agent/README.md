# research-agent

A demo Render Workflow that composes **four** task packages into a durable
research agent:

```
research.run(input)
  └─ exa.search                  chained run — discover bounded source URLs
  └─ firecrawl.startBatchScrape  chained run — start ONE observable batch job
  └─ firecrawl.awaitBatchScrape  chained run — wait for terminal completion
  └─ firecrawl.getJobResults     chained runs — consume bounded pages by cursor
  └─ Promise.all(llm.summarize)  parallel fan-out — one chained run per source
  └─ llm.complete                chained run — synthesize one cited report
  └─ notion.upsertPage           chained run — write the report (skipped in dry-run)
```

The whole workflow lives in one small file, [`src/pipeline.ts`](src/pipeline.ts).
Every `ctx.run` on a package task is a durable run on its own instance with that
package's retry policy, visible in the dashboard. Firecrawl's start → await →
results split keeps each poll and each result page observable, and the pagination
loop advances by the opaque `nextCursor` Firecrawl returns (it rejects a repeated
cursor to avoid a loop).

## Prerequisites

```bash
pnpm install
pnpm -r build   # build the task packages this example imports
```

## Run it locally

```bash
cp examples/research-agent/.env.example examples/research-agent/.env   # then fill it in

# from the repo root:
render workflows dev -- pnpm -C examples/research-agent dev
# in another terminal:
render workflows tasks list --local                                    # lists research.run, ping, + composed tasks
render workflows start research.run --local \
  --input='[{"topic":"Durable workflows","maxSources":5}]'
render workflows start ping --local --input='[]'                       # -> "pong"
```

With `DRY_RUN=true` (the default) the workflow discovers, scrapes, summarizes,
and synthesizes a report, then **prints it to the dev-server console** without
writing to Notion. Set `DRY_RUN=false` (and `NOTION_DATABASE_ID`) to upsert a
page titled `Research: <topic>`.

## Configuration

Config resolves per-run overrides → environment → defaults. See
[`.env.example`](.env.example) for the full env contract, derived from all four
composed packages. The demo-specific knobs:

| Var                         | Default        | Purpose                                          |
| --------------------------- | -------------- | ------------------------------------------------ |
| `RESEARCH_TOPIC`            | — (required)   | Topic to research; or pass `{ topic }`.          |
| `RESEARCH_MAX_SOURCES`      | `8`            | Sources to scrape; clamped to 1..25.             |
| `RESEARCH_MAX_SOURCE_CHARS` | `8000`         | Per-source Markdown budget; clamped to 1k..50k.  |
| `DRY_RUN`                   | `true`         | `false` writes the report to Notion.             |
| `LLM_MODEL`                 | package default| Provider-prefixed model for summarize/complete.  |
| `NOTION_DATABASE_ID`        | —              | Target database; report is skipped if unset.     |
| `NOTION_TITLE_PROPERTY`     | `Name`         | Title column name.                               |

Vendor credentials (`EXA_API_KEY`, `FIRECRAWL_API_KEY`, the LLM key, and
`NOTION_TOKEN`) belong to their packages and are read lazily at first use; the
example code never reads them.

## Payload limits

Every document-bearing call carries an explicit bound so no argument or result
approaches the Render Workflows 4 MB platform cap. `runResearchImpl` passes
`maxResults: maxSources` and `maxContentChars: maxSources * maxSourceChars` to
each `firecrawl.getJobResults` page, truncates each source to `maxSourceChars`
before summarizing, and stops paginating at `maxSources` documents. The clamps
on `maxSources` (1..25) and `maxSourceChars` (1,000..50,000) keep a single run's
scraped content well under the cap.

## Testing

```bash
pnpm -C examples/research-agent test        # Tier 1: hermetic; fakes injected at the operation seam
pnpm -C examples/research-agent typecheck
pnpm -C examples/research-agent build
RUN_LIVE=1 pnpm -C examples/research-agent test:live   # Tier 2: opt-in; bills Exa + Firecrawl + LLM
```

Tier 1 tests inject fake package operations through the `ResearchOperations`
seam — no secrets, no network. **Passing Tier 1 tests is not end-to-end
verification.** The live suite (guarded by `RUN_LIVE=1`) hits real vendors in
dry-run mode and requires explicit approval before running.

## Deploy

Deploy the workflow from the Dashboard or define a `type: workflow` service in a [Blueprint](https://render.com/docs/blueprint-spec).
See the repo root [README](../../README.md#deploy-runbook) for the full runbook.
In short: **New > Workflow**, root directory the repo root (this is a pnpm
workspace), build `pnpm install && pnpm -r build`, start
`node examples/research-agent/dist/main.js`; then a separate cron job runs
`node examples/research-agent/dist/cron-trigger.js` on a schedule.
