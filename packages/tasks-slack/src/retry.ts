import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * Retry policy for retryable Slack calls — covers transient 5xx and network
 * blips. Backoff over ~1s, 2s, 4s, 8s. Vendor tuning stays here as the single
 * source of truth (ADR-0005).
 */
export const SLACK_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a human reacts" policy. SDK 0.6.0 has no native
 * sleep/await, so `slack.awaitReaction` polls by throwing until the reaction is
 * present and the durable retry re-runs it — every 10s for up to ~1h. Built from
 * cadence via the shared `awaitRetry` helper (360 attempts × 10s).
 */
export const AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1000,
});

/** A lost response can hide an accepted write. Let the caller reconcile it. */
export const SLACK_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
