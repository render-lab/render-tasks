# @render-lab/tasks-braintrust

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/braintrust/#verification)

**Before running these operations**

- `braintrust.deleteDatasetRows`, `braintrust.upsertDatasetRows`, `braintrust.logExperimentResults`, `braintrust.runEval` — Use a test dataset and stable row IDs. Check the target dataset and row count before overwriting or deleting examples.
<!-- verification:end -->

Durable [Braintrust](https://www.braintrust.dev/) dataset, evaluation,
experiment, and human-review tasks for [Render Workflows](https://render.com/docs/workflows).
Twelve namespaced `braintrust.*` tasks that turn Braintrust's REST API into
replay-safe workflow steps: seed a dataset, run a scored evaluation, log and
summarize experiment results, gate a release on quality thresholds, and block a
workflow until humans finish reviewing.

## Why direct REST (no SDK)

This pack calls the Braintrust REST API directly over `fetch` and adds **no**
Braintrust SDK, CLI, or transpiler dependency. The Braintrust JS SDK is built
around in-process `Eval()` execution and code bundling — it wants to *run* your
task and scorers in the same process. A durable workflow task must instead pass
**saved-function references** across a JSON boundary (ADR-0003) and let the
durable retry policy be the single source of truth for retries (ADR-0005). A
thin REST port keeps every attempt one observable run, keeps the boundary
JSON-only, and keeps vendor retries off. Credentials are read lazily on the
first call, never at import (ADR-0007).

## Install

```bash
pnpm add @render-lab/tasks-braintrust
```

`@renderinc/sdk` is a peer dependency that accepts any 1.x (ADR-0001, ADR-0031), so
the pack uses the copy your workflow service installs. `@render-lab/tasks-core` comes in
as a regular dependency.

```ts
// Importing the package root registers all 12 braintrust.* tasks.
import "@render-lab/tasks-braintrust";

// Or import specific tasks / raw impls to compose and unit-test.
import {
  ensureDataset,
  runEval,
  gateExperiment,
  gateExperimentImpl,
} from "@render-lab/tasks-braintrust";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `braintrust.ensureDataset` | `EnsureDatasetInput` | `DatasetDTO` | `BRAINTRUST_RETRY` (find-or-create) |
| `braintrust.upsertDatasetRows` | `UpsertDatasetRowsInput` | `UpsertDatasetRowsResult` | `BRAINTRUST_RETRY` (stable ids) |
| `braintrust.listDatasetRows` | `ListDatasetRowsInput` | `ListDatasetRowsResult` | `BRAINTRUST_RETRY` (read) |
| `braintrust.deleteDatasetRows` | `DeleteDatasetRowsInput` | `DeleteDatasetRowsResult` | `BRAINTRUST_RETRY` (idempotent delete) |
| `braintrust.runEval` | `RunEvalInput` | `ExperimentSummaryDTO` | `BRAINTRUST_NO_RETRY` (launch) |
| `braintrust.ensureExperiment` | `EnsureExperimentInput` | `ExperimentDTO` | `BRAINTRUST_RETRY` (find-or-create) |
| `braintrust.logExperimentResults` | `LogExperimentResultsInput` | `LogExperimentResultsResult` | `BRAINTRUST_RETRY` (stable ids) |
| `braintrust.summarizeExperiment` | `SummarizeExperimentInput` | `ExperimentSummaryDTO` | `BRAINTRUST_RETRY` (read) |
| `braintrust.gateExperiment` | `GateExperimentInput` | `GateExperimentResult` | `BRAINTRUST_NO_RETRY` (release decision) |
| `braintrust.addFeedback` | `AddFeedbackInput` | `AddFeedbackResult` | `BRAINTRUST_RETRY` (convergent update) |
| `braintrust.getReviewProgress` | `GetReviewProgressInput` | `ReviewProgressDTO` | `BRAINTRUST_RETRY` (read) |
| `braintrust.awaitReview` | `AwaitReviewInput` | `ReviewProgressDTO` | `BRAINTRUST_REVIEW_RETRY` (poll) |

### Saved function references

`braintrust.runEval` accepts **only** `SavedFunctionRef` values
(`{ functionId, version? }`) for its `task` and `scores` — never JavaScript
callbacks or inline source. Register your task and scorers in Braintrust first,
then reference them by id. This keeps the task boundary JSON-serializable and
lets Braintrust run the eval server-side.

### Stable row IDs

`upsertDatasetRows` and `logExperimentResults` require a stable, non-blank `id`
on every row and reject duplicates. Braintrust upserts by that id, so a durable
retry overwrites the same records instead of appending duplicates — that is what
makes these writes replay-safe under `BRAINTRUST_RETRY`. `deleteDatasetRows`
uses Braintrust's `_object_delete` soft delete, so repeats and already-absent
rows converge to success; an empty id list is an idempotent no-op.

### Evaluation is a launch (zero retries)

`runEval` starts a fresh evaluation run with no caller-supplied stable identity,
so a retry would launch a second run. It uses `BRAINTRUST_NO_RETRY`. Resume or
inspect a run afterward with `summarizeExperiment` rather than re-running.

### Gate threshold semantics

`gateExperiment` reads one experiment summary and evaluates
`GateThresholds` against it — it never polls or mutates vendor state and uses
`BRAINTRUST_NO_RETRY` (an unmet quality bar is a terminal release decision, not
a transient error):

- `minimumScores[key]` compares `summary.scores[key].score` with `>=`.
- `maximumErrorRate` compares `summary.metrics.error_rate.metric` with `<=`.
- `minimumReviewed` compares the reviewed count from `getReviewProgress` with
  `>=`, and requires `reviewScoreKey`.

A missing score or metric produces a violation with `actual: null`. On any
violation the task throws an error that begins with `Release gate failed:`
followed by the JSON-serialized `GateViolation[]`; on success it returns
`{ passed: true, summary }`.

```ts
// Fail the deploy unless quality holds and reviewers signed off.
await ctx.run(gateExperiment, {
  experimentId,
  reviewScoreKey: "human_quality",
  thresholds: {
    minimumScores: { accuracy: 0.9, faithfulness: 0.85 },
    maximumErrorRate: 0.02,
    minimumReviewed: 50,
  },
});
```

### BTQL-backed review progress and seven-day polling

`getReviewProgress` derives `reviewed`, `total`, `pending`, and `complete` from
a parameterized [BTQL](https://www.braintrust.dev/docs/reference/btql) query
that counts only root rows and escapes the caller's score key and experiment id.
`complete` is `total > 0 && reviewed >= total`.

`awaitReview` is a poll-with-throw durable wait: it reads progress once per
attempt and throws while the review is pending, so the fixed-interval
`BRAINTRUST_REVIEW_RETRY` re-runs it **every 30 seconds for up to seven days**.
It returns only once the review is `complete` and, when `minimumReviewed` is
set, at least that many rows are reviewed.

```ts
// Human-in-the-loop review lifecycle.
await ctx.run(addFeedback, {
  experimentId,
  rowId: "row-42",
  scores: { human_quality: 1 },
  comment: "looks good",
  source: "api",
});
const progress = await ctx.run(awaitReview, {
  experimentId,
  scoreKey: "human_quality",
  minimumReviewed: 50,
});
```

## Payload and 4 MB limits

Every list and read is bounded:

- `listDatasetRows` accepts a `limit` of 1 to 1000.
- `upsertDatasetRows` and `logExperimentResults` accept 1 to 1000 rows per call.
- `deleteDatasetRows` accepts at most 1000 ids per call.

Serialized task results are also capped: any read whose JSON payload would reach
or exceed **4 MB** throws with guidance to lower the limit or narrow the request,
rather than exceeding the Workflows argument/result boundary. Lower the `limit`
and page with the returned cursor.

## Environment

Credentials are read **lazily on the first Braintrust call**, never at import,
and vendor-side (`fetch`) retries do not exist — the durable task retry policy
is the single source of truth.

| Variable | Required | Purpose |
| --- | --- | --- |
| `BRAINTRUST_API_KEY` | Yes | Authenticates the first Braintrust API call |
| `BRAINTRUST_API_URL` | No | Overrides `https://api.braintrust.dev` for self-hosted or test endpoints |

## No webhook adapter

Braintrust does not publish a signed inbound event contract for this surface, so
this pack ships **no** `./webhooks` subpath (ADR-0017). Review completion is
observed by polling with `braintrust.awaitReview`, not by an inbound webhook.

## Testing

```bash
pnpm -C packages/tasks-braintrust test        # Tier 1: hermetic, no secrets/network
pnpm -C packages/tasks-braintrust build
pnpm -C packages/tasks-braintrust typecheck

# Tier 2: opt-in live integration — needs RUN_LIVE=1, BRAINTRUST_API_KEY, and
# BRAINTRUST_PROJECT_ID.
RUN_LIVE=1 pnpm -C packages/tasks-braintrust test:live
```
