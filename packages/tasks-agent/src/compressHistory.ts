import { task } from "@renderinc/sdk/workflows";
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

export const compressHistoryDefaultDeps: CompressHistoryDeps = {
  complete: (input) => completeImpl(input),
};

/**
 * Raw implementation of agent.compressHistory — summarize a long trace so it fits
 * back into the model's context. Composes the LLM through the same `complete`
 * seam as the other reasoning tasks (so llm.complete's retry/backoff applies) and
 * returns the model's summary text verbatim. An empty history yields an empty
 * summary without calling the model.
 */
export async function compressHistoryImpl(
  input: CompressHistoryInput,
  deps: CompressHistoryDeps = compressHistoryDefaultDeps,
): Promise<CompressHistoryResult> {
  if (input.history.length === 0) return { summary: "" };

  const model = input.model ?? process.env.LLM_MODEL ?? DEFAULT_MODEL;
  const { system, prompt } = buildCompressPrompt(input);
  const res = await deps.complete({ prompt, system, model });

  return { summary: res.text.trim() };
}

/** agent.compressHistory — durable trace summarization. */
export const compressHistory = task(
  { name: "agent.compressHistory", retry: AGENT_RETRY },
  compressHistoryImpl,
);
