import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Discord REST calls — covers transient 5xx, rate limits, and
 * network blips. Backoff over ~1s, 2s, 4s.
 */
export const DISCORD_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a human clicks a button" policy. SDK 0.6.0 has no native
 * sleep/await, so `discord.awaitButton` polls by throwing until a matching click
 * is recorded and the durable retry re-runs it — ~every 10s for up to ~1h.
 */
export const AWAIT_BUTTON_RETRY: Retry = {
  maxRetries: 360,
  waitDurationMs: 10_000,
  backoffScaling: 1,
};
