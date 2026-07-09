import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Postgres — covers transient connection drops, failovers, and
 * deadlocks. Backoff over ~1s, 2s, 4s. Vendor retries are off, so this is the
 * single source of truth for re-attempts (ADR-0005).
 *
 * Note: a durable retry re-runs the whole task, so a non-idempotent write that
 * partially succeeded before a crash could double-apply. Prefer `upsert` /
 * idempotent SQL, or wrap multiple writes in `transaction` (one atomic attempt).
 */
export const PG_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
