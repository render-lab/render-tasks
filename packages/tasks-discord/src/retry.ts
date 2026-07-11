import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * Retry policy for Discord REST calls — covers transient 5xx, rate limits, and
 * network blips. Backoff over ~1s, 2s, 4s. Vendor tuning stays here as the
 * single source of truth (ADR-0005).
 */
export const DISCORD_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a human clicks a button" policy. SDK 0.6.0 has no native
 * sleep/await, so `discord.awaitButton` polls by throwing until a matching click
 * is recorded and the durable retry re-runs it — every 10s for up to ~1h. Built
 * from cadence via the shared `awaitRetry` helper (360 attempts × 10s).
 */
export const AWAIT_BUTTON_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1000,
});

/**
 * Durable "wait until a human reacts" policy for `discord.awaitReaction`. Unlike
 * `awaitButton`, reactions are readable from the REST API, so the task re-polls
 * the message's reactions — every 10s for up to ~1h (360 attempts × 10s).
 */
export const AWAIT_REACTION_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1000,
});
