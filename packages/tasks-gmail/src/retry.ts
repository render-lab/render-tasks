import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * Retry policy for the Gmail REST API — covers transient 5xx, rate limits, and
 * network blips. Backoff over ~1s, 2s, 4s. Vendor retries are off, so this is
 * the single source of truth for retries (ADR-0005).
 */
export const GMAIL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Durable "wait until a human replies" policy for `gmail.awaitReply`. SDK 0.6.0
 * has no native sleep/await, so the task polls by throwing until a matching
 * reply appears and the durable retry re-runs it — every 15s for up to ~1h.
 * Built from cadence via the shared `awaitRetry` helper (ADR-0005 keeps vendor
 * tuning in `GMAIL_RETRY`; this is mechanical poll cadence).
 */
export const AWAIT_REPLY_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 60 * 60 * 1000,
});

/** A lost response can hide an accepted write. Let the caller reconcile it. */
export const GMAIL_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};
