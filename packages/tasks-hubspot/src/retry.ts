import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for the HubSpot CRM API — covers transient 5xx and the API's
 * per-app rate limits. Backoff over ~1s, 2s, 4s. The `@hubspot/api-client`
 * built-in retry/limiter is left off so this durable retry is the single source
 * of truth for re-attempts (every attempt is one observable run).
 */
export const HUBSPOT_RETRY: Retry = {
  maxRetries: 3,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
