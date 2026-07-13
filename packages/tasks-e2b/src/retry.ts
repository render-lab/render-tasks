import type { Retry } from "@renderinc/sdk/workflows";

// Every e2b.* task carries one of these three policies. The durable task retry
// is the single source of truth (ADR-0005) — the E2B SDK performs no automatic
// API-level retries, so there is nothing to disable on the vendor side; the
// port just never adds one.

/**
 * Reads, listings, logs, and metrics (`getSandbox`, `readFile`, `listFiles`,
 * `getSandboxLogs`, `getSandboxMetrics`). These are side-effect-free, so
 * retrying transient network / rate-limit / 5xx failures is always safe.
 * Backoff over ~1s, 2s, 4s.
 */
export const E2B_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Convergent lifecycle operations (`createSandbox`, `pauseSandbox`,
 * `resumeSandbox`, `killSandbox`). Creation is safe to retry because it is
 * find-or-create by the reserved `_render_tasks_idempotency_key` metadata key —
 * a retried attempt after a lost response re-finds the sandbox instead of
 * spawning a second. Pause / resume / kill are convergent: re-running one
 * drives toward the same terminal state, and the port normalizes an
 * already-terminal vendor response to success.
 */
export const E2B_LIFECYCLE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for non-idempotent side effects: command execution
 * (`runCommand`), code execution (`runCode`), and file writes (`writeFiles`).
 * These have observable, non-convergent effects (a re-run re-executes a command
 * or re-applies a write), so a hidden retry would silently run them twice. A
 * failure surfaces to the caller as a single observable attempt.
 */
export const E2B_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};
