import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { CloseExperimentInput, CloseExperimentResult } from "./types.js";

/**
 * Raw implementation of langsmith.closeExperiment. Setting an experiment's end
 * time is a convergent update: closing an already-closed experiment simply sets
 * the same end time again, so it is replay-safe under LANGSMITH_RETRY. When the
 * caller omits `endTime` the port stamps a deterministic ISO timestamp.
 */
export async function closeExperimentImpl(
  ctx: TaskContext,
  input: CloseExperimentInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<CloseExperimentResult> {
  if (input.experimentId.trim().length === 0) {
    throw new Error(
      "langsmith.closeExperiment requires a non-blank experimentId.",
    );
  }
  return deps.langsmith.closeExperiment(input);
}

/** Set an experiment's end time (convergent). */
export const closeExperiment = task(
  { name: "langsmith.closeExperiment", retry: LANGSMITH_RETRY },
  closeExperimentImpl,
);
