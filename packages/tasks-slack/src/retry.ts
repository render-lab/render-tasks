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

/**
 * Durable "wait until a human reacts" policy. SDK 0.6.0 has no native
 * sleep/await, so `slack.awaitReaction` polls by throwing until the reaction is
 * present and the durable retry re-runs it — ~every 10s for up to ~1h.
 */
export const AWAIT_RETRY: Retry = {
  maxRetries: 360,
  waitDurationMs: 10_000,
  backoffScaling: 1,
};
