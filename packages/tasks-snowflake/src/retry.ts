import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * General retry for every Snowflake SQL API request — submissions, status
 * checks, result-partition reads, and cancels. Backoff over ~1s, 2s, 4s
 * covers transient network failures, HTTP 429, and 5xx (ADR-0005; vendor-side
 * retries do not exist for raw `fetch`).
 *
 * Unlike most write tasks, submissions can safely retry: every submission
 * carries a caller-generated UUID `requestId` and the port always sends
 * `retry=true`, so Snowflake deduplicates a resent submission against the
 * original rather than executing the statement twice. Status, results, and
 * cancel are naturally idempotent reads/convergent operations.
 */
export const SNOWFLAKE_REQUEST_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Fixed-interval await cadence for the poll-by-throwing awaiter
 * (`awaitStatement`): poll every 10s for up to 1 hour before giving up.
 */
export const SNOWFLAKE_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
