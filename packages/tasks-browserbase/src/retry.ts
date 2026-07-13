import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for the browserbase.* pack. The durable task retry is the only
 * automatic retry layer — the vendor SDK is constructed with `maxRetries: 0`
 * (ADR-0005) — so these constants are the single source of truth for how each
 * operation reacts to a transient network, rate-limit, or 5xx failure.
 */

/**
 * Reads and download retrieval: session/context reads, download listing and
 * content fetch, session logs, and replay metadata. Safe to repeat, so retry
 * transient failures with backoff over ~1s, 2s, 4s.
 */
export const BROWSERBASE_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Convergent lifecycle updates: session creation (find-or-create by the
 * reserved `_render_tasks_idempotency_key` metadata), session close, and
 * context delete. A retried attempt converges on the same terminal state
 * rather than duplicating paid work, so retrying is safe.
 */
export const BROWSERBASE_CONVERGENT_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for non-idempotent, side-effecting operations: context
 * creation, browser actions, screenshot capture, and uploads. A silent replay
 * after an ambiguous failure could create a duplicate context, re-run a click,
 * or double-upload, so every attempt must be one observable durable run.
 */
export const BROWSERBASE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};
