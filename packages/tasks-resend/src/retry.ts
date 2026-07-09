import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * Retry policy for sending email — covers transient provider 5xx and network
 * blips. Backoff over ~1s, 2s, 4s, 8s. Vendor tuning stays here as the single
 * source of truth (ADR-0005).
 */
export const EMAIL_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a human replies" policy. SDK 0.6.0 has no native
 * sleep/await, so `resend.awaitReply` polls by throwing until a matching reply is
 * found and the durable retry re-runs it — every 15s for up to ~1h. Built from
 * cadence via the shared `awaitRetry` helper (240 attempts × 15s).
 */
export const AWAIT_REPLY_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 60 * 60 * 1000,
});
