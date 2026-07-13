import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * Transient retry for read-only and absolute convergent-write PostHog calls
 * (`evaluateFlags`, `updateFeatureFlag`). Backoff over ~1s, 2s, 4s covers
 * transient network failures and 5xx. Vendor-side retries are off; the durable
 * task retry is the single source of truth (ADR-0005).
 */
export const POSTHOG_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for ingestion and non-idempotent creates (`capture`,
 * `captureBatch`, `identify`, `groupIdentify`, `createFeatureFlag`, `runQuery`,
 * `createExport`, `createAnnotation`). Optional event identity does not prove
 * every ingestion replay deduplicates, and creates can duplicate external work
 * after an ambiguous timeout, so a retried attempt is unsafe.
 */
export const POSTHOG_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};

/**
 * Fixed-interval await cadence for `awaitQuery`: poll every 5s for up to 30
 * minutes. The awaiter polls by throwing while the query is incomplete.
 */
export const POSTHOG_QUERY_RETRY: Retry = awaitRetry({
  everyMs: 5_000,
  forMs: 30 * 60 * 1_000,
});

/**
 * Fixed-interval await cadence for `awaitExport`: poll every 15s for up to 2
 * hours. Exports are slower to materialize than queries, so the window is
 * wider and the interval longer.
 */
export const POSTHOG_EXPORT_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 2 * 60 * 60 * 1_000,
});
