import { awaitRetry } from "@render-lab/tasks-core";
import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Transient retry for reads and replay-safe convergent writes (getFlag,
 * getApprovalRequest, and the four convergent flag mutations). Backoff over
 * ~1s, 2s, 4s. Vendor-side retries are off, so this is the single source of
 * truth per ADR-0005.
 */
export const LAUNCHDARKLY_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for non-idempotent creates and applies (createFlag,
 * createApprovalRequest, reviewApprovalRequest, applyApprovalRequest,
 * scheduleFlagChange). A timed-out attempt is ambiguous and a retry could
 * duplicate external work, so the durable task makes exactly one attempt.
 */
export const LAUNCHDARKLY_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};

/**
 * Fixed-interval await cadence for awaitApproval: poll every 15s for up to 24
 * hours. The awaiter throws while the request is pending so this durable retry
 * re-runs the task, and returns once the request is approved (ADR-0005).
 */
export const LAUNCHDARKLY_APPROVAL_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 24 * 60 * 60 * 1_000,
});
