import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for sending email — covers transient provider 5xx and network
 * blips. Backoff over ~1s, 2s, 4s, 8s.
 */
export const EMAIL_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a human replies" policy. SDK 0.6.0 has no native
 * sleep/await, so `email.awaitReply` polls by throwing until a matching reply is
 * found and the durable retry re-runs it — ~every 15s for up to ~1h.
 */
export const AWAIT_REPLY_RETRY: Retry = {
  maxRetries: 240,
  waitDurationMs: 15_000,
  backoffScaling: 1,
};
