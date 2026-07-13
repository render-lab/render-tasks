import type { Retry } from "@renderinc/sdk/workflows";

// Vendor retries are off (the client is constructed with `maxRetries: 0`): the
// durable task retry is the single source of truth so every attempt is one
// observable run (ADR-0005).

/**
 * Retry policy for the Sanity Content Lake API — covers 429 rate limits and
 * transient 5xx. Backoff over ~1s, 2s, 4s. Used by reads and by idempotent
 * writes (`createOrReplace`/`createIfNotExists`, patches, deletes) where replay
 * converges on the same result.
 */
export const SANITY_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero-retry policy for non-idempotent writes without a caller-supplied identity
 * — a bare `create` on a document with no `_id`, where a network blip could
 * otherwise create a duplicate. The durable task still records the one attempt.
 * `createDocument` selects this automatically for that case (ADR-0018).
 */
export const SANITY_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
