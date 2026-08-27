import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  completeImpl,
  extractJson,
  DEFAULT_MODEL,
  type CompleteInput,
  type CompleteResult,
} from "@render-lab/tasks-llm";
import { buildPlanPrompt } from "./prompts.js";
import { AGENT_RETRY } from "./retry.js";
import type { PlanInput, PlanResult } from "./types.js";

export interface PlanDeps {
  complete: (input: CompleteInput) => Promise<CompleteResult>;
}

/**
 * Production deps for plan. A factory rather than a constant: dispatching a
 * chained run needs the calling task's context, which only exists per run.
 */
export const planDefaultDeps = (ctx: TaskContext): PlanDeps => ({
  complete: (input) => completeImpl(ctx, input),
});

/**
 * Raw implementation of agent.plan — turn a goal into an ordered list of steps.
 * Best-effort: an unparseable response yields an empty plan rather than throwing,
 * since a plan is advisory (the loop can still run without it).
 */
export async function planImpl(
  ctx: TaskContext,
  input: PlanInput,
  deps: PlanDeps = planDefaultDeps(ctx),
): Promise<PlanResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const { system, prompt } = buildPlanPrompt(input);
  const res = await deps.complete({ prompt, system, model, ledger: input.ledger });

  const parsed = extractJson<{ steps?: unknown }>(res.text);
  const steps = Array.isArray(parsed?.steps)
    ? parsed.steps.map((s) => String(s))
    : [];
  return { steps, model: res.model };
}

/** Goal decomposition. */
export const plan = task({ name: "agent.plan", retry: AGENT_RETRY }, planImpl);
