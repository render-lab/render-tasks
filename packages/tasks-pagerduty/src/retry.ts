import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for PagerDuty (Events API v2 + REST) — covers transient 5xx,
 * rate limits, and network blips. Backoff over ~1s, 2s, 4s, 8s.
 */
export const PD_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
