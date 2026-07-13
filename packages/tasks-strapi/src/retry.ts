import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for the Strapi REST API — covers transient 5xx and network blips
 * from a self-hosted Strapi. Backoff over ~1s, 2s, 4s. Reads, updates, and
 * deletes (all keyed by a stable `documentId`) converge on replay.
 */
export const STRAPI_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero-retry policy for `create` — Strapi assigns a fresh `documentId` server
 * side, so a retried create after a lost response would make a duplicate. The
 * durable task still records the single attempt (ADR-0018).
 */
export const STRAPI_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
