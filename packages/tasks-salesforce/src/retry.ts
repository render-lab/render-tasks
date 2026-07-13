import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * General retry for Salesforce read calls (getRecord, queryRecords, getBulkJob,
 * getBulkResults). Covers transient network failures, HTTP 429, and HTTP 5xx.
 * Backoff over ~1s, 2s, 4s. Vendor-side retries are off; this durable policy is
 * the single source of truth per ADR-0005.
 */
export const SALESFORCE_READ_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Retry for replay-safe writes: updateRecord and deleteRecord are convergent on
 * a stable record ID, upsertRecord keys on an external ID, and cancelBulkJob is
 * idempotent (already-terminal responses are normalized by the port). Retrying
 * any of these cannot create a duplicate side effect.
 */
export const SALESFORCE_SAFE_WRITE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for creates and bulk submissions (createRecord, submitBulkIngest,
 * submitBulkQuery). These have no stable idempotency key, so a retried attempt
 * would create a second record or a second bulk job rather than resume the
 * first.
 */
export const SALESFORCE_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 1_000,
  backoffScaling: 1,
};

/**
 * Fixed-interval await cadence for the poll-by-throwing awaiter (awaitBulkJob):
 * poll every 15s for up to 1 hour before giving up.
 */
export const SALESFORCE_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 15_000,
  forMs: 60 * 60 * 1_000,
});
