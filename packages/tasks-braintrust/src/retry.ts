import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * General retry for Braintrust REST calls whose replay is convergent:
 * find-or-create (`ensureDataset`, `ensureExperiment`), stable-row writes
 * (`upsertDatasetRows`, `logExperimentResults`), convergent updates
 * (`addFeedback`), reads (`listDatasetRows`, `summarizeExperiment`,
 * `getReviewProgress`), and deletes (`deleteDatasetRows`, applied as an
 * idempotent `_object_delete` insert). Backoff over ~1s, 2s, 4s. Vendor-side
 * retries do not exist for raw `fetch`; this is the single source of truth
 * (ADR-0005).
 */
export const BRAINTRUST_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries. Used only for `runEval` (launches a new evaluation run without
 * a caller-supplied stable identity, so a retry would start a second run) and
 * `gateExperiment` (an unmet quality threshold is a terminal release decision,
 * not a transient error).
 */
export const BRAINTRUST_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};

/**
 * Fixed-interval await cadence for `awaitReview`: poll every 30s for up to
 * seven days while human reviewers apply feedback.
 */
export const BRAINTRUST_REVIEW_RETRY: Retry = awaitRetry({
  everyMs: 30_000,
  forMs: 7 * 24 * 60 * 60 * 1_000,
});
