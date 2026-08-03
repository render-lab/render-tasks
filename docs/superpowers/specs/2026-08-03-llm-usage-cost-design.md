# Design: run-scoped cost tracking for LLM tasks

**Date:** 2026-08-03 (v2 — full redesign; v1's pull-only aggregation superseded)
**Status:** Draft, pending review
**Packages:** `@render-lab/tasks-llm` (primary), `@render-lab/tasks-render-kv` (list ops), `@render-lab/tasks-agent` (ledger forwarding)

## Goal

Show the **breakdown and total cost of a workflow run** — including complex, deeply
composed runs (`agent.loop`: N steps × llm calls + history compression) — as
observability, not enforcement. The feature is **totally optional**: a workflow that
never asks for cost tracking touches nothing new; enabling it is one env var
(`REDIS_URL`, already the KV pack's contract) plus one line in the workflow.

## Verified constraints

- **Tasks have no run identity.** The SDK's `/input` payload is `{task_name, input}`
  only; `TaskContext` exposes only `executeTask`; no run/task-run id reaches task code
  (verified against `@renderinc/sdk` dist). Correlation must therefore travel **in task
  inputs**.
- **Deps don't cross task boundaries.** Subtask args are JSON-serialized over the UDS
  socket, so a live KV port can't be injected into durable subtask calls — only into
  direct impl calls (tests). Production wiring must be self-contained defaults.
- **No ambient context.** Each subtask executes in its own process;
  `AsyncLocalStorage` does not propagate. Module-level accumulators are unreliable
  under durable retries. (Both were rejected in v1 and stay rejected.)
- **Replay safety.** The workflow function re-executes on resume with memoized subtask
  results, so a generated ledger id must itself come from a task (memoized), never
  from inline `randomUUID()` in orchestrator code.
- Only JSON-serializable DTOs cross task boundaries (ADR-0003); all new fields and
  results are plain JSON.

## Design overview

```
llm.openCostLedger()                      → { ledgerId }        (durable, replay-safe id)
llm.withLedger(ledger)                    → bound llm tasks     (pure input currying)
llm.*({ ..., ledger })                    → appends one usage record to KV per attempt
agent.loop({ goal, ledger })              → forwards ledger to step/reflect/compress
llm.costReport({ ledger, close? })        → { lines, totals }   (breakdown + total)
KV key llm:cost:<ledgerId>, TTL backstop  → nothing lives forever
```

Ledger records are appended **at the leaf** (inside each llm task attempt), so the
breakdown is complete no matter how deeply calls are composed — the only obligation on
a composed task is to **forward one string**.

## Components

### 1. Per-task usage on result DTOs (raw signal — kept from v1)

`LlmUsage` in `types.ts`, added as optional `usage?` to every `llm.*` result
(`ClassifyResult`, `SummarizeResult`, `CompleteResult`, `ExtractResult`,
`ChatTurnResult`, `ModerateResult`, `TranslateResult`, `RerankResult`, `EmbedResult`):

```ts
export interface LlmUsage {
  inputTokens?: number;
  outputTokens?: number;
  /** Estimated from the pricing table; undefined for unknown models — never guessed. */
  estimatedCostUsd?: number;
}
```

Additive and optional (gateways may omit usage). This is the raw material each ledger
record is built from, and gives per-task visibility even with no ledger. It is **not**
the aggregation mechanism — the ledger is.

### 2. Pricing (`tasks-llm/src/pricing.ts`)

- Table keyed by the **provider-prefixed** model string (`"anthropic/claude-opus-4-8"`),
  which is what callers pass and what survives gateway routing unchanged.
- `ModelPricing = { inputUsdPerMTok: number; outputUsdPerMTok?: number }` (output
  absent for embeddings). Bundled defaults for the models the package names, marked
  **estimates** with a cached-as-of date; verify against provider pricing pages at
  implementation time.
- `LLM_PRICING` env var: JSON of the same shape, merged over defaults; read lazily;
  malformed JSON **throws** at first use (silently ignoring a user's pricing config is
  worse than failing loud). Unknown model → cost `undefined`, tokens still reported.
- Exported pure helper: `estimateCostUsd(model, {inputTokens?, outputTokens?})`.

### 3. `tasks-render-kv`: list operations (general capability, not ledger-private)

- Extend `KvPort` with `listPush(key, values: string[], ttlSeconds?): Promise<number>`
  (RPUSH, refresh TTL when given) and
  `listRange(key, start?, stop?): Promise<string[]>` (LRANGE, full list by default).
- New tasks `kv.listPush` / `kv.listRange` (one per file, impls exported, `KV_RETRY`),
  following the pack's existing shape. `redisPort()` implements the new ops.

### 4. Cost ledger in `tasks-llm` (`src/costLedger.ts`)

- **Port** (agent.memory pattern — own minimal structural interface, no package
  dependency on tasks-render-kv):

  ```ts
  export interface CostLedgerPort {
    listPush(key: string, values: string[], ttlSeconds?: number): Promise<number>;
    listRange(key: string, start?: number, stop?: number): Promise<string[]>;
    del(keys: string[]): Promise<number>;
  }
  ```

  The extended `KvPort` satisfies it structurally.
- **Default wiring (deliberate deviation from agent.memory's "no default"):** the
  default deps construct an ioredis-backed port **lazily from `REDIS_URL` at first
  ledger use** — same lazy/fail-close semantics as `redisPort()`. agent.memory refuses
  a default because a storeless scratchpad silently loses data; the ledger instead
  fails loudly (ledger requested + no `REDIS_URL` → clear error), so a default is safe
  and it is what makes setup "one env var". The port stays injectable via `LlmDeps`
  for tests and overrides. Rationale recorded in the ADR. Concretely this adds
  `ioredis` to tasks-llm as a regular dependency (encapsulated like the vendor SDKs,
  ADR-0001); the client is only ever constructed at first ledger use.
- **Input field:** every `llm.*` input gains optional `ledger?: string`. Absent →
  zero ledger code runs, no client constructed. Present → after the provider call, the
  impl appends one JSON record:

  ```ts
  { task: "llm.classify", model, inputTokens?, outputTokens?,
    estimatedCostUsd?, at: <ISO timestamp> }
  ```

  to `llm:cost:<ledgerId>` with the TTL refreshed. Timestamps inside a task attempt
  are fine (side effects are per-attempt; only orchestrator code must be
  deterministic).
- **Append is best-effort.** A failed ledger write logs a warning and does NOT fail
  the task: failing would trigger a durable retry that re-runs the provider call —
  paying real money again for an observability write. Documented trade-off: a KV
  outage can drop lines from the breakdown; it can never break or double-bill a
  workflow.
- **Retries are visible.** Each attempt that reaches the provider appends a record, so
  the ledger reflects actual spend including failed-then-retried attempts — something
  result-carried usage structurally cannot see.
- **TTL backstop:** default 48h, refreshed per append, overridable via
  `LLM_COST_LEDGER_TTL_SECONDS`. Crashed runs clean themselves up.

### 5. New tasks and helpers (`tasks-llm`)

- **`llm.openCostLedger()` → `{ ledgerId }`** — generates a UUID. Being a durable task
  makes the id replay-stable (memoized), which inline generation in the workflow body
  would not be. Callers may also skip it and pass any string they own (issue id, cron
  timestamp) as `ledger` — uniqueness is then theirs to guarantee.
- **`llm.withLedger(ledgerOrId)`** — pure helper (not a task): returns the `llm.*`
  task functions with `ledger` pre-filled via input currying. Same registered tasks
  underneath — no re-registration, no rename-on-override concerns.

  ```ts
  const ledger = await llm.openCostLedger();
  const $llm = llm.withLedger(ledger);
  const labels = await $llm.classify({ text, labels: LABELS });
  const run = await agent.loop({ goal, ledger: ledger.ledgerId });
  const cost = await llm.costReport({ ledger: ledger.ledgerId });
  ```

- **`llm.costReport({ ledger, close? })` → `{ lines, totals }`** — reads the list,
  aggregates per `(task, model)`:

  ```ts
  lines:  Array<{ task: string; model: string; calls: number;
                  inputTokens: number; outputTokens: number;
                  estimatedCostUsd?: number }>
  totals: { calls: number; inputTokens: number; outputTokens: number;
            estimatedCostUsd?: number }
  ```

  Cost sums cover the records that priced (`undefined` only when none did).
  `close: true` deletes the key after reading; otherwise the TTL cleans up, so a
  report can be taken mid-run without destroying the ledger.

### 6. `tasks-agent`: forward the ledger (the composition contract, demonstrated)

- `LoopInput`, `StepInput`, `PlanInput`, `ReflectInput`, `RouteInput`,
  `CompressHistoryInput` gain optional `ledger?: string`.
- `agent.loop` forwards `ledger` into every `step` / `reflect` / `compressHistory`
  call; those forward it to the underlying `llm.*` inputs. One string, no usage
  folding.
- This is the general rule for any pack composing llm tasks: **accept `ledger`,
  forward `ledger`.** A composed task that forgets shows up as visibly missing lines
  in the breakdown (detectable), not a silently-low total.

### 7. Env contract & docs

- `tasks-llm` README env contract adds: `LLM_PRICING` (optional),
  `LLM_COST_LEDGER_TTL_SECONDS` (optional), and `REDIS_URL` (**only** when cost
  tracking is used; links to the tasks-render-kv contract).
- README section: semantics ("estimates, not invoices"), best-effort appends, retry
  visibility, unknown-model/gateway behavior, the forward-the-ledger rule for
  composing packs.
- Example workflows: explicitly **out of scope for this change** (will be updated
  separately).

### 8. Testing (Tier 1, hermetic)

- Fake `ChatFn` + in-memory `CostLedgerPort`: each llm task appends the right record
  when `ledger` is set; appends nothing when absent; a throwing port warns but does
  not fail the task.
- Pricing: known/unknown model, `LLM_PRICING` override, malformed override throws.
- `kv.listPush` / `kv.listRange` impls against a fake `KvPort`.
- `costReport`: aggregation per (task, model), partial-priced totals, `close`
  deletes.
- `withLedger`: curries `ledger` into inputs, passes everything else through.
- `tasks-agent`: with fake deps, `loop({ ledger })` forwards the id into every
  `step`/`reflect`/`compressHistory` input.
- Replay-safety: `openCostLedger` is a task (id memoized); no clock/random use in any
  orchestrator-level helper (`withLedger` is pure).

### 9. ADR

One new ADR: **run-scoped cost ledger over Render KV**. Records: correlation-in-inputs
(forced by the SDK exposing no run identity to tasks), leaf-append for
composition-proof breakdowns, best-effort appends (never re-bill for observability),
the default-wired lazy port (deviation from agent.memory's no-default, with rationale),
and rejected alternatives: result-carried usage as the sole aggregation (silent
undercount when composition forgets to fold), structured-log push (totals not
available in-workflow; no log-summing component), ambient collector (breaks across
processes/retries). Notes as future work: an SDK feature request to expose run ids to
task context, which would make correlation fully automatic and this design simpler.

## Out of scope

- Budget enforcement (the ledger is the foundation if wanted later).
- Updating the example workflows (separate change, per review discussion).
- Platform-level aggregation in the Render dashboard (needs SDK/run-tree support).
- Fixing the stale AGENTS.md repo map (flagged separately; worth doing).
