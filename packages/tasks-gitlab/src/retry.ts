import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for the GitLab REST API — covers transient 5xx, rate limits, and
 * network blips. Backoff over ~1s, 2s, 4s. It also powers `mergeWhenGreen`'s
 * poll-with-retry: a "pending" throw re-runs the task until the pipeline
 * resolves. Vendor retries are off, so this is the single source of truth for
 * retries (ADR-0005).
 */
export const GITLAB_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
