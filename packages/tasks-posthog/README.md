# @render-lab/tasks-posthog

<!-- verification:start -->
> **Experimental · Unit tested · TypeScript**
> No live checks recorded for these 12 operations. Unit tests use simulated dependencies.
> Pin an exact version. [See results](https://render-tasks-website.onrender.com/tasks/posthog/#verification)

**Before running these operations**

- `posthog.createFeatureFlag`, `posthog.updateFeatureFlag` — Check the project, rollout percentage and audience before changing what users see.
- `posthog.createExport`, `posthog.identify`, `posthog.groupIdentify`, `posthog.captureBatch` — Exports and identity changes may expose or join customer data. Use synthetic records and verify the destination.
<!-- verification:end -->

Durable [PostHog](https://posthog.com) tasks for [Render Workflows](https://render.com/docs/workflows):
event ingestion, feature flag evaluation and management, async HogQL queries,
insight/dashboard exports, and timeline annotations.

**Vendor-first, direct HTTP.** PostHog is a tool teams *choose*, so this is a
brand pack that stays full-fidelity to the PostHog ingestion and REST APIs
([ADR-0013](../../docs/adr/0013-vendor-first-package-shape.md)). It talks to
PostHog over `fetch` through the shared `createHttpClient`
([ADR-0014](../../docs/adr/0014-shared-task-core-mechanism-library.md)) — no
PostHog SDK dependency, and no second generic HTTP client. Vendor-side retries
are off; the durable task retry is the single source of truth
([ADR-0005](../../docs/adr/0005-baked-in-retry-vendor-retries-off.md)).

## Install

```bash
pnpm add @render-lab/tasks-posthog
# peer dependency, pinned exact:
pnpm add @renderinc/sdk
```

## Import

Importing the package registers all `posthog.*` tasks with the Workflows
`TaskRegistry` as a side effect. Import it once in your workflow service:

```ts
import "@render-lab/tasks-posthog";
```

Every snippet below runs inside one of your own tasks, where `ctx` is the run context the SDK passes in as the first argument.

Or import a specific task to compose it:

```ts
import { capture, awaitQuery, createAnnotation } from "@render-lab/tasks-posthog";
```

## Tasks

| Task | Input | Output | Retry |
| --- | --- | --- | --- |
| `posthog.capture` | `CaptureInput` | `IngestionResult` | `POSTHOG_NO_RETRY` |
| `posthog.captureBatch` | `CaptureBatchInput` (1..500 events) | `IngestionResult` | `POSTHOG_NO_RETRY` |
| `posthog.identify` | `IdentifyInput` | `IngestionResult` | `POSTHOG_NO_RETRY` |
| `posthog.groupIdentify` | `GroupIdentifyInput` | `IngestionResult` | `POSTHOG_NO_RETRY` |
| `posthog.evaluateFlags` | `EvaluateFlagsInput` | `EvaluateFlagsResult` | `POSTHOG_RETRY` |
| `posthog.createFeatureFlag` | `CreateFeatureFlagInput` | `FeatureFlagDTO` | `POSTHOG_NO_RETRY` |
| `posthog.updateFeatureFlag` | `UpdateFeatureFlagInput` | `FeatureFlagDTO` | `POSTHOG_RETRY` |
| `posthog.runQuery` | `RunQueryInput` | `QueryRunDTO` | `POSTHOG_NO_RETRY` |
| `posthog.awaitQuery` | `AwaitQueryInput` | `QueryResultDTO` | `POSTHOG_QUERY_RETRY` |
| `posthog.createExport` | `CreateExportInput` | `ExportRunDTO` | `POSTHOG_NO_RETRY` |
| `posthog.awaitExport` | `AwaitExportInput` | `ExportResultDTO` | `POSTHOG_EXPORT_RETRY` |
| `posthog.createAnnotation` | `CreateAnnotationInput` | `AnnotationDTO` | `POSTHOG_NO_RETRY` |

Only JSON-serializable DTOs cross a task boundary
([ADR-0003](../../docs/adr/0003-json-serializable-dtos.md)) — no `Response`,
`Date`, `Map`, or vendor client object is ever returned.

### Retry and idempotency

- **Ingestion runs under zero retries.** An optional `eventId` maps to PostHog's
  event UUID, but PostHog does not document every ingestion path as
  deduplicating on it, so a retried attempt could double-count. `capture`,
  `captureBatch`, `identify`, and `groupIdentify` all use `POSTHOG_NO_RETRY`.
- **Non-idempotent creates run under zero retries.** `createFeatureFlag`,
  `runQuery`, `createExport`, and `createAnnotation` can duplicate external work
  after an ambiguous timeout.
- **Reads and absolute convergent writes get transient retry** (`~1s, 2s, 4s`):
  `evaluateFlags` (read-only) and `updateFeatureFlag` (an absolute patch that
  replays to the same final state).
- **Await tasks poll by throwing** under a fixed-interval retry: `awaitQuery`
  polls every 5s for up to 30 minutes; `awaitExport` polls every 15s for up to
  2 hours. Each returns on success and throws a distinct terminal error on
  failure so a failure is never retried as ordinary progress.

## Lifecycle examples

### Async query

The PostHog query API is **not a bulk export mechanism** — it returns a bounded
JSON result. Start a query, then await it:

```ts
import { runQuery, awaitQuery } from "@render-lab/tasks-posthog";

const { queryId } = await ctx.run(runQuery, {
  query: { kind: "HogQLQuery", query: "select count() from events" },
  clientQueryId: `weekly-active-${runId}`,
});

// Poll-by-throwing until the query completes; rejects if the result exceeds the
// byte budget rather than crossing the 4 MB task boundary.
const result = await ctx.run(awaitQuery, { queryId, maxResultBytes: 1_000_000 });
console.log(result.results, result.byteCount);
```

### Export

Exports return a **presigned download URL, never file bytes** — the task follows
only the content redirect to capture the final HTTPS URL:

```ts
import { createExport, awaitExport } from "@render-lab/tasks-posthog";

const { exportId } = await ctx.run(createExport, { exportFormat: "csv", insightId: 42 });
const { downloadUrl } = await ctx.run(awaitExport, { exportId });
// Hand downloadUrl to a downstream fetch/storage task; the bytes never cross here.
```

### Feature flag + annotation for a guarded release

```ts
import { updateFeatureFlag, createAnnotation } from "@render-lab/tasks-posthog";

await ctx.run(updateFeatureFlag, { flagId: 7, rolloutPercentage: 25 });
await ctx.run(createAnnotation, { content: "Rolled beta to 25%", scope: "project" });
```

## Payload limits

Every result stays below the Render Workflows 4 MB argument/result limit:

- `captureBatch` accepts **1..500 events** and rejects a serialized body above
  **3,500,000 bytes**.
- `awaitQuery` measures the result with
  `Buffer.byteLength(JSON.stringify(results), "utf8")` and rejects anything above
  `maxResultBytes` (**default 1,000,000; hard maximum 3,500,000**). Narrow the
  query rather than raising the limit.
- `awaitExport` returns a **URL only**, never the exported file bytes.
- `rolloutPercentage` is bounded to **0..100**.

## Environment contract

Credentials are read **lazily at first use, never at import**
([ADR-0007](../../docs/adr/0007-env-contract-and-fail-fast.md)) — constructing
the default port never throws; only the first call needing a given credential
does. Ingestion and flag evaluation authenticate with the **project API key** in
the request body; management endpoints authenticate with the **personal API key**
(least-privilege scopes: feature flags, query, export, and annotation) in an
`Authorization: Bearer` header.

| Variable | Required | Purpose |
| --- | --- | --- |
| `POSTHOG_PROJECT_API_KEY` | For ingestion and flag evaluation | Project key read lazily by public ingestion/evaluation endpoints. |
| `POSTHOG_PERSONAL_API_KEY` | For flags, queries, exports, and annotations | Personal key with the documented least-privilege scopes. |
| `POSTHOG_PROJECT_ID` | For management endpoints | Numeric project/environment ID. |
| `POSTHOG_HOST` | No | PostHog host. Defaults to `https://us.posthog.com`. |

## Webhooks

This pack ships **no webhook adapter**. PostHog does not define one generic
outbound signature contract, so there is no `./webhooks` subpath to expose
([ADR-0017](../../docs/adr/0017-vendor-packs-own-webhook-adapters.md) applies
only where a vendor owns a signing scheme).

## Testing

```bash
pnpm -C packages/tasks-posthog test        # Tier 1: hermetic, no secrets/network
pnpm -C packages/tasks-posthog build
pnpm -C packages/tasks-posthog typecheck
RUN_LIVE=1 pnpm -C packages/tasks-posthog test:live   # Tier 2: real PostHog
```

Tier 1 tests inject a fake `PostHogPort`; Tier 2 live tests are guarded by
`describe.skipIf(!process.env.RUN_LIVE)` and never gate `pnpm -r test`
([ADR-0010](../../docs/adr/0010-two-tier-testing.md)).
