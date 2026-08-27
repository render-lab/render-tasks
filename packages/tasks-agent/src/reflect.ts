import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  completeImpl,
  extractJson,
  DEFAULT_MODEL,
  type CompleteInput,
  type CompleteResult,
} from "@render-lab/tasks-llm";
import { buildReflectPrompt } from "./prompts.js";
import { AGENT_RETRY } from "./retry.js";
import type { ReflectInput, ReflectResult } from "./types.js";

export interface ReflectDeps {
  complete: (input: CompleteInput) => Promise<CompleteResult>;
}

/**
 * Production deps for reflect. A factory rather than a constant: dispatching a
 * chained run needs the calling task's context, which only exists per run.
 */
export const reflectDefaultDeps = (ctx: TaskContext): ReflectDeps => ({
  complete: (input) => completeImpl(ctx, input),
});

/**
 * Raw implementation of agent.reflect — judge whether the goal is met and give a
 * one-line critique. Best-effort parse: a missing/garbled response is treated as
 * "not done" with an empty critique rather than throwing.
 */
export async function reflectImpl(
  ctx: TaskContext,
  input: ReflectInput,
  deps: ReflectDeps = reflectDefaultDeps(ctx),
): Promise<ReflectResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const { system, prompt } = buildReflectPrompt(input);
  const res = await deps.complete({ prompt, system, model, ledger: input.ledger });

  const parsed = extractJson<{ done?: unknown; critique?: unknown }>(res.text);
  return {
    done: parsed?.done === true,
    critique: typeof parsed?.critique === "string" ? parsed.critique : "",
    model: res.model,
  };
}

/** Progress critique. */
export const reflect = task(
  { name: "agent.reflect", retry: AGENT_RETRY },
  reflectImpl,
);
