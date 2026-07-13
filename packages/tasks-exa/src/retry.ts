import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

// Vendor retries are off (exa-js has no configurable retry): the durable task
// retry is the single source of truth so every attempt is one observable run
// (ADR-0005). Five policies cover the shapes of Exa work.

/** Reads (search, getContents, answer, listWebsetItems): retry transient 5xx / rate limits. */
export const EXA_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Writes with a stable recoverable identity (`createWebset`, keyed by the
 * caller's `externalId`): safe to retry because a duplicate create is recovered
 * by reading that external ID.
 */
export const EXA_IDEMPOTENT_WRITE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Creates without a stable recoverable identity (`startAgent`,
 * `createWebsetMonitor`): zero retries so a network blip can't silently spawn a
 * second run/monitor. The durable task still records the single attempt.
 */
export const EXA_CREATE_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};

/** Cancels/deletes: idempotent (already-terminal / missing is normalized to success), so retry freely. */
export const EXA_CANCEL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Fixed-interval poll for the `await*` tasks: re-run every 10s for up to an
 * hour. Mechanical cadence lives in tasks-core; see {@link awaitRetry}.
 */
export const EXA_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
