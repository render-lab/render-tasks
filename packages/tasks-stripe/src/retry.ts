import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Stripe's API — covers transient network/5xx and lock errors.
 * Backoff over ~2s, 4s, 8s. Vendor retries are OFF (`maxNetworkRetries: 0`), so
 * this durable retry is the single source of truth: every attempt is one
 * observable run.
 */
export const STRIPE_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 2_000,
  backoffScaling: 2,
};
