import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for the Jira REST API — covers transient 5xx, rate limits, and
 * network blips. Backoff over ~1s, 2s, 4s. Vendor-side retries are off (raw
 * `fetch`), so the durable task retry is the single source of truth.
 */
export const JIRA_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
