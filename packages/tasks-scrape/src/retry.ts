import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for network fetches — covers transient DNS/connection failures,
 * 429s, and 5xx. Backoff over ~1s, 2s, 4s. Client errors (4xx other than 429)
 * are returned to the caller, not retried.
 */
export const SCRAPE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

export const NO_RETRY: Retry = { maxRetries: 0, waitDurationMs: 0 };
