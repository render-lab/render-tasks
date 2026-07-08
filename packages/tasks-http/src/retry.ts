import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for `http.request` — covers transient network blips and 5xx
 * responses (the impl throws on `status >= 500`). Backoff over ~1s, 2s, 4s.
 */
export const HTTP_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a condition is met" policy for `http.poll`. SDK 0.6.0 has
 * no native sleep/await, so the task throws when the `until` predicate is not
 * yet satisfied and this policy re-runs it — poll ~every 5s for up to ~30m.
 */
export const POLL_RETRY: Retry = {
  maxRetries: 360,
  waitDurationMs: 5_000,
  backoffScaling: 1,
};
