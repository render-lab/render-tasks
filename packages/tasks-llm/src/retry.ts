import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy tuned for LLM provider rate limits (HTTP 429) and transient 5xx.
 * Exponential backoff over ~2s, 4s, 8s, 16s, 32s. Vendor SDK retries are turned
 * off in chat.ts, so this durable policy is the only retry layer — every attempt
 * is a distinct, observable run.
 */
export const LLM_RETRY: Retry = {
  maxRetries: 5,
  waitDurationMs: 2_000,
  backoffScaling: 2,
};
