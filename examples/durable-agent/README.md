# durable-agent

A **durable ReAct agent** as a Render Workflow — the flagship demo for the moat.
It composes four packages and, crucially, **survives a crash mid-loop**:

```ts
// tools.ts — each tool is a Render task (ADR-0012)
registerAgentTool({ spec: fetchUrlSpec,     run: async (ctx, { url })      => (await ctx.run(request, { url })).body.slice(0, 4000) }); // http.request
registerAgentTool({ spec: recordFindingSpec, run: async (ctx, { markdown }) => { await ctx.run(appendBlock, { pageId, markdown }); return "recorded"; } }); // notion.appendBlock

// agent.ts — the workflow glue
await ctx.run(upsertPage, { databaseId, title: `Agent: ${goal}`, markdown });  // notion.upsertPage (ensure a page)
const result = await ctx.run(loop, { goal, toolNames: ["fetchUrl", "recordFinding"], maxSteps, model }); // agent.loop
```

## Why it matters — the moat

`agent.loop` drives **step → tool → step**, where *each step decision* (`agent.step`)
and *each tool call* (`http.request`, `notion.appendBlock`) is a **durable subtask**
with its own retry policy and dashboard lineage (see [ADR-0012](../../docs/adr/0012-durable-agent-loop.md)).

If the process crashes mid-loop, the SDK re-runs `agent.loop` from the top, but every
completed subtask — every step the model already decided, every URL already fetched,
every finding already written to Notion — **replays from the checkpoint cache**,
fast-forwarding to exactly where it left off. The loop parks work across a restart
instead of starting over or double-writing. That only holds while the loop is
deterministic given its history, which is why the nondeterministic parts (the LLM
call, the HTTP fetch, the Notion write) live inside wrapped subtasks.

The tools also **reuse `@render-lab/tasks-http` and `@render-lab/tasks-notion`
unchanged** — the same `request` / `appendBlock` other demos use. Assemble an agent,
don't write one.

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

- **Tier 1** (`test/agent.test.ts`) — hermetic composition: `loopImpl` wired with a
  scripted fake `step` and real tool bindings whose `run` calls the task impls with
  faked ports (a fake `fetch`, a fake `NotionPort`). No secrets, no network. Gates
  `pnpm -r test`.
- **Tier 2** (`test/agent.live.test.ts`) — opt-in live run (`RUN_LIVE=1`) against a
  real model and a scratch Notion database; skipped by default.

```bash
pnpm -C examples/durable-agent test        # Tier 1 (Tier 2 skipped)
RUN_LIVE=1 pnpm -C examples/durable-agent test:live   # Tier 2
```
