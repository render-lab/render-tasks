import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { EnsureExperimentInput, ExperimentDTO } from "./types.js";

/**
 * Raw implementation of langsmith.ensureExperiment. A LangSmith experiment is a
 * tracing project bound to a reference dataset. Find-or-create by exact name, so
 * a replay under LANGSMITH_RETRY converges. The port rejects an existing project
 * whose reference dataset differs from the requested one — a conflicting
 * identity is an error, never silently ignored.
 */
export async function ensureExperimentImpl(
  ctx: TaskContext,
  input: EnsureExperimentInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<ExperimentDTO> {
  if (input.name.trim().length === 0) {
    throw new Error("langsmith.ensureExperiment requires a non-blank name.");
  }
  if (input.referenceDatasetId.trim().length === 0) {
    throw new Error(
      "langsmith.ensureExperiment requires a non-blank referenceDatasetId.",
    );
  }
  return deps.langsmith.ensureExperiment(input);
}

/** Find or create an experiment by exact name. */
export const ensureExperiment = task(
  { name: "langsmith.ensureExperiment", retry: LANGSMITH_RETRY },
  ensureExperimentImpl,
);
