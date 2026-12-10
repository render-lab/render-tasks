# durable-agent

The research agent fetches sources and records findings on a Notion page. `durableAgent.run` resolves the page once and builds the `recordFinding` tool for that page. It runs the task pack’s `loopImpl` in the same process, dispatching each model decision to `agent.step`. The fetch tool dispatches `http.request`, and the write tool passes the page ID and Markdown to `durableAgent.appendFinding`.

## Retry behavior

The parent and the append task each make one attempt. Repeating an append after a lost response could duplicate blocks. If a run fails, inspect the page and the child task history before starting another run. A new run can repeat earlier writes.

## Run it locally

```bash
cp examples/durable-agent/.env.example examples/durable-agent/.env   # set ANTHROPIC_API_KEY + AGENT_GOAL
render workflows dev -- pnpm -C examples/durable-agent dev
# in another terminal:
render workflows tasks list --local                                   # agent.*, llm.*, notion.*, http.*, durableAgent.run, ping
render workflows start durableAgent.run --local --input='[{}]'        # config from .env
```

With `DRY_RUN=true` (default) and no `NOTION_DATABASE_ID`, the agent runs the full
ReAct loop but the `recordFinding` tool **prints findings to the console** — no Notion
setup needed. Set `DRY_RUN=false` + `NOTION_TOKEN` + `NOTION_DATABASE_ID` (integration
shared with the database) and the same code upserts a page (idempotent by title) and
appends each finding into Notion.

## Configuration

| Var | Package | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | tasks-llm | Model auth for `agent.step` (or use `LLM_BASE_URL`/`LLM_API_KEY`). |
| `LLM_MODEL` | tasks-llm | Default model (e.g. `anthropic/claude-opus-4-8`). |
| `NOTION_TOKEN` | tasks-notion | Notion integration token; only needed when `DRY_RUN=false`. |
| `NOTION_DATABASE_ID` | tasks-notion | Database findings are written into. |
| `NOTION_TITLE_PROPERTY` | tasks-notion | Title column name (default `Name`). |
| `AGENT_GOAL` | durable-agent | What the agent should accomplish (also the page title). |
| `AGENT_MAX_STEPS` | durable-agent | Cap on ReAct steps (default 10). |
| `DRY_RUN` | durable-agent | `true` (default) logs findings; `false` writes to Notion. |
| `RUN_LIVE` | durable-agent | Opt in to the Tier 2 live test. |

## Tests (ADR-0010)

- **Tier 1** (`test/agent.test.ts`) runs the example with scripted child responses and checks the task inputs for overlapping runs and dry runs.
- **Tier 2** (`test/agent.live.test.ts`) — opt-in live run (`RUN_LIVE=1`) against a
  real model and a scratch Notion database; skipped by default.

```bash
pnpm -C examples/durable-agent test        # Tier 1 (Tier 2 skipped)
RUN_LIVE=1 pnpm -C examples/durable-agent test:live   # Tier 2
```
