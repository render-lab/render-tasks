import type { Retry } from "@renderinc/sdk/workflows";

/**
 * Retry policy for the agent-level orchestration tasks (agent.plan/step/reflect/
 * loop). The underlying LLM calls are already retried inside tasks-llm (LLM_RETRY),
 * so this is a small extra layer covering transient orchestration failures —
 * short backoff over ~1s, 2s. Vendor retries stay off; the durable task retry is
 * the single source of truth.
 */
export const AGENT_RETRY: Retry = {
  maxRetries: 2,
  waitDurationMs: 1_000,
  backoffScaling: 2,
};

export const LOOP_RETRY: Retry = { maxRetries: 0, waitDurationMs: 0 };
