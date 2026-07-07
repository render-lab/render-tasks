import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Slack incoming webhooks — covers transient 5xx and network
 * blips. Backoff over ~1s, 2s, 4s, 8s.
 */
export const SLACK_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
