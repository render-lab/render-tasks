import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Contentful reads (Delivery + Management queries) and for
 * `deleteEntry`, whose port swallows a 404 so a repeat delete converges. Covers
 * 429 rate limits and transient 5xx. Backoff over ~1s, 2s, 4s.
 */
export const CONTENTFUL_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero-retry policy for version-based writes: create/update/publish/unpublish
 * (entries and assets). Each consumes the current `sys.version` and bumps it, so
 * a blind replay after a lost response would hit a 409 VersionMismatch and fail
 * a write that actually succeeded. Zero retries keeps every attempt one
 * observable run; the workflow re-reads the version and re-issues if needed
 * (ADR-0005, ADR-0018).
 */
export const CONTENTFUL_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
