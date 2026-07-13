import type { Retry } from "@renderinc/sdk/workflows";
import { awaitRetry } from "@render-lab/tasks-core";

/**
 * General retry for synchronous Firecrawl calls (scrape, map, search, cancel,
 * result pages) — covers transient network failures and 5xx. Backoff over
 * ~1s, 2s, 4s. Vendor-side retries are off; this is the single source of
 * truth per ADR-0005.
 */
export const FIRECRAWL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for job-starting calls (startCrawl, startBatchScrape,
 * startExtract). These create a new remote job with no stable idempotency
 * key, so a retried attempt would start a second job rather than resume the
 * first (ADR-0018 does not apply — Firecrawl has no find-or-create).
 */
export const FIRECRAWL_TRIGGER_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
};

/**
 * Retry for cancel calls. Cancelling is idempotent — a 404 (already
 * finished/expired) is normalized to `{ status: "cancelled" }` by the port,
 * not thrown — so retrying a cancel call is safe.
 */
export const FIRECRAWL_CANCEL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Fixed-interval await cadence for the poll-by-throwing awaiters
 * (awaitCrawl, awaitBatchScrape, awaitExtract): poll every 10s for up to 1
 * hour before giving up.
 */
export const FIRECRAWL_AWAIT_RETRY: Retry = awaitRetry({
  everyMs: 10_000,
  forMs: 60 * 60 * 1_000,
});
