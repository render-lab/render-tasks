import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Render Key Value — covers transient connection drops and
 * failovers. Backoff over ~1s, 2s, 4s. Vendor retries are off, so this is the
 * single source of truth for re-attempts (ADR-0005).
 *
 * Note: the durable retry re-runs the whole task. `set`/`expire`/`del`/`lock`
 * are idempotent; `incr` is NOT — a retry after a crash mid-increment can
 * double-count. Use `set` of an absolute value, or a dedupe lock, where exactness
 * matters.
 */
export const KV_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
