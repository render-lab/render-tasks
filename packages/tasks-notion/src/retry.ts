import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for Notion's API — covers 429 rate limits (Notion allows ~3
 * requests/sec per integration) and transient 5xx. Backoff over ~1s, 2s, 4s, 8s.
 */
export const NOTION_RETRY: Retry = {
  maxRetries: 4,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};
