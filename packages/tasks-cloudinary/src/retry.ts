import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Transient retry for the safe, convergent Cloudinary operations: uploads
 * (guarded by a deterministic public-id find-or-create), reads, absolute
 * updates, convergent rename, normalized delete, restore, and set-like tag
 * mutations. Backoff over ~1s, 2s, 4s. Cloudinary's SDK exposes no automatic
 * request-retry knob, so this durable policy is the single source of truth
 * (ADR-0005).
 */
export const CLOUDINARY_SAFE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/**
 * Zero retries for the destructive and billable operations: `replaceAsset`
 * (overwriting is intentionally destructive) and `generateDerivatives` (a
 * replay can enqueue and charge for duplicate transformation work). A single
 * observable attempt is the correct behavior for these.
 */
export const CLOUDINARY_NO_RETRY: Retry = {
  maxRetries: 0,
  waitDurationMs: 0,
  backoffScaling: 1,
};
