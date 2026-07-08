import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for the Intercom REST API — covers transient 5xx, rate limits,
 * and network blips. Backoff over ~1s, 2s, 4s.
 */
export const INTERCOM_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
