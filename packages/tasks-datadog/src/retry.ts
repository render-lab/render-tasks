import { awaitRetry } from "@render-lab/tasks-core";
import type { Retry } from "@renderinc/sdk/workflows";

/**
 * General retry for reads and replay-safe convergent writes (monitor search,
 * get monitor, get/update incident, update todo, cancel downtime, search
 * events). Backoff over ~1s, 2s, 4s. Vendor-side retries are off; the durable
 * task retry is the single source of truth (ADR-0005).
 */
export const DATADOG_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for non-idempotent creates (create incident, create todo,
 * schedule downtime, post event). These have no stable request idempotency
 * key, so a retried attempt would duplicate the remote work rather than
 * converge (ADR-0005).
 */
export const DATADOG_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};

/**
 * Fixed-interval await cadence for the poll-by-throwing recovery awaiter
 * (awaitMonitorRecovery): poll every 15s for up to 1 hour before giving up.
 */
export const DATADOG_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 60 * 60 * 1_000,
});
