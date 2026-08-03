# ADR-0027: run-scoped LLM cost ledger over Render KV

- **Status:** Accepted
- **Date:** 2026-08-03
- **Deciders:** Render Tasks maintainers

## Context

Workflows that compose several `llm.*` calls — directly, or nested inside
`agent.loop`'s steps and history compression — have no way to see the breakdown or
total cost of a run. Two SDK realities force the shape of the fix: the `/input`
payload a task receives is `{task_name, input}` only, so **no run or task-run id
reaches task code**; and subtask args are JSON-serialized over the UDS socket, so a
live port (a KV client) can't be injected into a durable subtask call — only into
direct impl calls in tests. Correlation must therefore travel as a plain string
inside task inputs, and production wiring must be self-contained. Module-level
accumulators and `AsyncLocalStorage` were considered and rejected: each subtask runs
in its own process, and durable retries make in-memory state unreliable.

## Decision

A run-scoped cost ledger, keyed by a caller-supplied or minted id, stored in Render
KV:

- Every `llm.*` input gains optional `ledger?: string`. Absent, no ledger code runs.
  Present, the impl appends one JSON record — `{ task, model, inputTokens?,
  outputTokens?, estimatedCostUsd?, at }` — to `llm:cost:<ledgerId>` **after** its
  provider call, inside the task attempt (side effects are fine per-attempt; only
  orchestrator code must stay deterministic).
- `llm.openCostLedger()` mints the id as a task (not a helper), so the SDK's
  checkpoint cache memoizes it and a workflow replay reuses the same id instead of
  minting a new one. `llm.withLedger(ledgerOrId)` is a pure currying helper — same
  registered tasks, `ledger` pre-filled. `llm.costReport({ ledger, close? })` reads
  and aggregates per `(task, model)`.
- **Appends are best-effort.** A KV write failure logs a warning and never fails the
  task: failing would trigger a durable retry, which re-runs the provider call and
  spends real money again purely to satisfy an observability write. A KV outage can
  drop lines from the breakdown; it can never re-bill or break a workflow.
- `tasks-llm` declares a minimal structural `CostLedgerPort` (`listPush`,
  `listRange`, `del`) rather than depending on `tasks-render-kv` — the same pattern
  `agent.memory` uses. It **deviates from `agent.memory`'s "no default"**: the
  default deps construct an ioredis-backed port lazily from `REDIS_URL`, validated
  (fail-close) **before** the provider call. `agent.memory` refuses a default because
  a storeless scratchpad silently loses data; the ledger is safe to default because
  misconfiguration fails loudly, pre-spend, instead of silently losing data — so
  enabling cost tracking is one env var, not a wired-up port.
- Pricing is a bundled table of estimates keyed by the provider-prefixed model string
  (survives gateway routing unchanged), overridable via `LLM_PRICING` (malformed JSON
  throws — silently ignoring a user's override is worse than failing loud). A model
  absent from the table reports tokens with `estimatedCostUsd: undefined`, never
  guessed.
- The composition rule for any pack that calls `llm.*`: **accept `ledger`, forward
  `ledger`** — never fold usage yourself. `tasks-agent`'s `loop` / `step` / `plan` /
  `reflect` / `route` / `compressHistory` demonstrate this by forwarding one string
  into every underlying call.

## Consequences

- Retried attempts are visible in the ledger as separate lines — something usage
  carried only on a result DTO structurally can't show, since a retried attempt's
  result may never surface to the orchestrator.
- A KV outage silently drops ledger lines (documented, not silent-undercount-by-design
  — the workflow itself is never affected).
- A pack that composes `llm.*` and forgets to forward `ledger` shows up as visibly
  *missing* lines in the breakdown, not a quietly wrong total — the failure mode is
  detectable.
- If the SDK later exposes a run/task-run id to task context, correlation becomes
  automatic and this design simplifies — worth revisiting as a feature request rather
  than reworking now.

## Alternatives rejected

- **Result-carried usage as the sole aggregation mechanism.** Cheap, but any composing
  task that forgets to fold usage produces a silent undercount rather than a visible
  gap — the opposite failure mode we want.
- **Structured-log push.** Requires a log-summing component outside the workflow;
  totals aren't available in-workflow when a caller wants `costReport` mid-run.
- **Ambient collector (module-level accumulator or `AsyncLocalStorage`).** Breaks
  across process boundaries and durable retries — already ruled out by the verified
  SDK constraints above.

## References

- Design spec: `docs/superpowers/specs/2026-08-03-llm-usage-cost-design.md`.
- Implementation: `packages/tasks-llm/src/costLedger.ts`, `src/costReport.ts`,
  `src/openCostLedger.ts`, `src/withLedger.ts`, `src/pricing.ts`.
- Composition reference: `packages/tasks-agent/src/loop.ts` and sibling task inputs.
- Related: [ADR-0001](0001-sdk-peer-dependency-shared-registry.md) (peer-dep shared
  registry, why a live port can't cross a subtask boundary), agent.memory's
  no-default port pattern in `packages/tasks-agent/README.md`.
