import type { Retry } from "@renderinc/sdk/workflows";

/** Short backoff for agent planning, step, and reflection tasks. */
export const AGENT_RETRY: Retry = {
  maxRetries: 2,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

/** Retrying the whole loop can dispatch a completed tool call again. */
export const LOOP_RETRY: Retry = { maxRetries: 0, waitDurationMs: 0 };
