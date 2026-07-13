import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * General retry for synchronous Zendesk reads and safe writes — covers transient
 * network failures, HTTP 429, and HTTP 5xx. Backoff over ~1s, 2s, 4s. Vendor-side
 * retries are off; the durable task retry is the single source of truth (ADR-0005).
 *
 * Used for: getTicket, searchTickets, listTicketComments, getJobStatus,
 * incrementalExportTickets, and verifyWebhook.
 */
export const ZENDESK_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Retry for writes that carry an optimistic-concurrency token, so a replay is
 * safe: updateTicket and startBulkUpdate both send `updated_stamp` + `safe_update`,
 * and a stale replay surfaces as a 409 conflict rather than a lost update.
 */
export const ZENDESK_SAFE_WRITE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for writes with no idempotency key: createTicket and replyToTicket.
 * A retried attempt would create a second ticket or a duplicate comment, so the
 * durable task must fail fast and let a human or upstream logic decide.
 */
export const ZENDESK_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};

/**
 * Fixed-interval await cadence for the poll-by-throwing awaiter (awaitJob): poll
 * every 10s for up to 30 minutes before giving up.
 */
export const ZENDESK_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 30 * 60 * 1_000,
});
