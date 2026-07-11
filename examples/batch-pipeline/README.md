# batch-pipeline

A stateful fan-out Workflow built entirely on **Render's own primitives** —
composing [`@render-lab/tasks-render-postgres`](../../packages/tasks-render-postgres),
[`tasks-render-kv`](../../packages/tasks-render-kv),
[`tasks-llm`](../../packages/tasks-llm), and
[`tasks-scrape`](../../packages/tasks-scrape).

## What `batch.run` does

1. **Bootstrap** — `postgres.migrate` creates the `documents` table (idempotent,
   ledger-tracked, so re-runs are a no-op).
2. **Fan out** — for each `{ id, url }` item, in parallel:
   - `kv.lock` (SET NX EX) acquires a per-id lock so two concurrent runs never
     double-work the same id; a lost lock **skips** the item.
   - `scrape.fetch` pulls the URL,
   - `llm.summarize` condenses it,
   - `postgres.upsert` writes `{ id, url, summary, words }` (insert-or-update by
     `id`, so re-runs update in place),
   - `kv.incr` bumps a `batch:processed` counter,
   - `kv.unlock` releases the lock (in a `finally`).
3. **Read back** — `postgres.query` returns the row count as proof the writes
   landed.

Every `await` is a durable chained run with that package's own retry policy —
crash mid-batch and the run resumes from its last checkpoint.

## Run it

```bash
pnpm -r build
render workflows dev -- pnpm -C examples/batch-pipeline dev
render workflows start batch.run --local --input='[{"items":[{"id":"example-com","url":"https://example.com"}]}]'
```

## Environment

See [`.env.example`](.env.example). The essentials: `DATABASE_URL` (Render
Postgres) and `REDIS_URL` (Render Key Value) — both injected automatically for
linked instances over the private network — plus `ANTHROPIC_API_KEY` (or the
`LLM_*` gateway vars).

## Tests

- **Tier 1** (`pnpm -C examples/batch-pipeline test`) — hermetic composition test;
  fakes at every boundary, no network/DB/LLM.
- **Tier 2** (`RUN_LIVE=1 pnpm -C examples/batch-pipeline test:live`) — hits a real
  Render Postgres + Key Value + LLM. Creates a table and writes rows, so point it
  at a scratch database.
