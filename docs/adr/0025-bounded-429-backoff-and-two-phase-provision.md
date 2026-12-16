# ADR-0025: Bounded in-process 429 backoff + two-phase `provisionService` (429-storm fix)

- **Status:** Partially superseded by [ADR-0032](0032-orchestrator-retries.md) for parent retry and child replay behavior
- **Date:** 2026-07-20
- **Deciders:** Raph

## Context

A provisioning workflow received HTTP 429 responses from the Render API
`/services` endpoint about every 17 seconds for over 13 minutes. The run
never recovered.

```
Render API /services failed: 429 {"error": "rate limit exceeded"}
```

Two mechanisms combined to *sustain* the rate limit rather than clear it:

1. **Re-listing on every poll.** `provisionServiceImpl` called `ensureService` (a
   find-or-create that lists `/services`) at the top of **every** invocation.
   `PROVISION_RETRY` re-dispatches the whole task every 15s for ~20 min (80 attempts), so
   each doomed run re-listed all services. SDK 0.6.0's durable retry re-runs a task from
   the top — there is no within-task memoization — so the list fired on all 80 polls.
2. **No 429 awareness.** The shared HTTP client threw on any non-2xx and relied solely on
   the durable retry. It ignored `Retry-After`, applied no backoff growth or jitter, and
   re-fired the same request on a fixed 15s cadence. The Render control plane rate-limits a
   whole **workspace**, so concurrent services/runs shared one bucket and the retries kept
   the limit pinned.

ADR-0005 says the durable task retry is the single source of truth and vendor SDK retries
stay off. That rule targets *vendor-SDK* retry loops (opaque, doubled, un-observable). It
did not anticipate a control plane whose rate-limit window can only recover if the client
*stops* re-firing for a moment — which a fixed-cadence durable re-dispatch cannot express.

## Decision

**1. Two-phase `provisionService`.** Split provisioning so the `/services` list/create runs
**once**, and the durable re-poll reads the deploy **by id only**:

- **Phase 1** is a new wrapped task `render.ensureService` (find-or-create). Called from
  `provisionService` as a durable **subtask**, the SDK replays its completed result from the
  checkpoint cache when `PROVISION_RETRY` re-dispatches — so `/services` is listed once per
  provision, not once per poll. (Same subtask-memoization pattern as `agent.loop`/ADR-0012.)
- **Phase 2** polls `GET /services/{id}/deploys/{id}` via `getDeploy`. Terminal failure
  still **returns `{ live: false }`** (not a throw); in-progress still throws to re-poll
  (ADR-0018 idempotency and the terminal-vs-throw contract are unchanged).

**2. Bounded in-process 429/5xx backoff in the shared HTTP client** (`createHttpClient`,
opt-in via `HttpRetryOptions`). On a retryable status it honors `Retry-After`, else applies
full-jitter exponential backoff capped at `maxDelayMs`, for at most `maxRetries` attempts,
then throws to the durable layer. The Render client opts in (`RENDER_HTTP_BACKOFF`); other
clients are unchanged (omitting `retry` keeps the single-attempt behavior). Vendor SDK
retries stay off.

This is a **deliberate, bounded exception to ADR-0005**: it is *our* mechanism (not a
vendor SDK's), capped so it can never become an unbounded hidden loop, and it exists to let
the workspace rate-limit window recover before the durable policy — still the source of
truth for the long tail — ever sees the failure.

## Consequences

- The storm is broken from both ends: `/services` is listed once per provision, and a 429
  burst is absorbed (respecting the server's `Retry-After`) instead of re-fired every 15s.
- `render.ensureService` is now a public orchestration verb; it must stay a thin
  find-or-create so it remains a safe, idempotent, replayable subtask.
- The in-process backoff is bounded and injectable (`sleep`/`random`) for hermetic tests.
  **Failure mode if broken:** an unbounded or un-capped in-process loop would resurrect the
  very hidden-retry opacity ADR-0005 forbids — keep `maxRetries` small and finite.
- Future control-plane packs that share one workspace rate-limit bucket should reuse
  `HttpRetryOptions` rather than tuning only the durable `Retry`.

## References

- `packages/tasks-core/src/http.ts` (`HttpRetryOptions`, backoff loop),
  `packages/tasks-render/src/retry.ts` (`RENDER_HTTP_BACKOFF`),
  `packages/tasks-render/src/ensureService.ts`, `packages/tasks-render/src/provisionService.ts`.
- Builds on [ADR-0005](0005-baked-in-retry-vendor-retries-off.md) (bounded exception),
  [ADR-0018](0018-idempotent-provision-find-or-create.md) (find-or-create idempotency),
  and the subtask-memoization pattern of [ADR-0012](0012-durable-agent-loop.md).
