import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for GitHub's REST API — covers secondary rate limits and
 * transient 5xx. Backoff over ~1s, 2s, 4s.
 */
export const GITHUB_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
