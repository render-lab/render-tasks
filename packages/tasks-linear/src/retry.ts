import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Linear's GraphQL API — covers transient 5xx and rate
 * limits. Backoff over ~1s, 2s, 4s. Vendor SDK retries are not enabled, so this
 * durable retry is the single source of truth for re-attempts.
 */
export const LINEAR_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
