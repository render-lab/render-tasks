import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  completeImpl,
  DEFAULT_MODEL,
  type CompleteInput,
  type CompleteResult,
} from "@render-lab/tasks-llm";
import { buildCompressPrompt } from "./prompts.js";
import { AGENT_RETRY } from "./retry.js";
import type {
  CompressHistoryInput,
  CompressHistoryResult,
} from "./types.js";

export interface CompressHistoryDeps {
  complete: (input: CompleteInput) => Promise<CompleteResult>;
}

/**
 * Production deps for compressHistory. A factory rather than a constant: dispatching a
 * chained run needs the calling task's context, which only exists per run.
 */
export const compressHistoryDefaultDeps = (ctx: TaskContext): CompressHistoryDeps => ({
  complete: (input) => completeImpl(ctx, input),
});

/**
 * Raw implementation of agent.compressHistory — summarize a long trace so it fits
 * back into the model's context. Composes the LLM through the same `complete`
 * seam as the other reasoning tasks (so llm.complete's retry/backoff applies) and
 * returns the model's summary text verbatim. An empty history yields an empty
 * summary without calling the model.
 */
export async function compressHistoryImpl(
  ctx: TaskContext,
  input: CompressHistoryInput,
  deps: CompressHistoryDeps = compressHistoryDefaultDeps(ctx),
): Promise<CompressHistoryResult> {
  if (input.history.length === 0) return { summary: "" };

  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const { system, prompt } = buildCompressPrompt(input);
  const res = await deps.complete({ prompt, system, model, ledger: input.ledger });

  return { summary: res.text.trim() };
}

/** Trace summarization. */
export const compressHistory = task(
  { name: "agent.compressHistory", retry: AGENT_RETRY },
  compressHistoryImpl,
);
