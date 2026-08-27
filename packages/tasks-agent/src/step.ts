import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  completeImpl,
  extractJson,
  DEFAULT_MODEL,
  type CompleteInput,
  type CompleteResult,
} from "@render-lab/tasks-llm";
import { buildStepPrompt } from "./prompts.js";
import { AGENT_RETRY } from "./retry.js";
import type { AgentAction, StepInput, StepResult } from "./types.js";

/**
 * The single injected dependency of the agent's reasoning tasks: a completion
 * function. Defaults to tasks-llm's `completeImpl`, so the durable `llm.complete`
 * retry/backoff still applies; tests inject a fake to make the model output
 * deterministic.
 */
export interface StepDeps {
  complete: (input: CompleteInput) => Promise<CompleteResult>;
}

/**
 * Production deps for step. A factory rather than a constant: dispatching a
 * chained run needs the calling task's context, which only exists per run.
 */
export const stepDefaultDeps = (ctx: TaskContext): StepDeps => ({
  complete: (input) => completeImpl(ctx, input),
});

/**
 * Raw implementation of agent.step — one ReAct decision. Builds the prompt,
 * asks the model, and parses a single JSON AgentAction (a tool call or a final
 * answer). Throws when the model output can't be parsed so AGENT_RETRY re-runs it.
 */
export async function stepImpl(
  ctx: TaskContext,
  input: StepInput,
  deps: StepDeps = stepDefaultDeps(ctx),
): Promise<StepResult> {
  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const { system, prompt } = buildStepPrompt(input);
  const res = await deps.complete({ prompt, system, model, ledger: input.ledger });

  const action = extractJson<AgentAction>(res.text);
  if (!action || (action.type !== "tool" && action.type !== "final")) {
    throw new Error(
      `agent.step: could not parse a valid AgentAction from model output: ${res.text.slice(
        0,
        200,
      )}`,
    );
  }
  if (action.type === "tool" && !action.tool) {
    throw new Error(
      `agent.step: model returned a tool action without a tool name: ${res.text.slice(
        0,
        200,
      )}`,
    );
  }

  return { ...action, model: res.model };
}

/** One ReAct decision. */
export const step = task({ name: "agent.step", retry: AGENT_RETRY }, stepImpl);
