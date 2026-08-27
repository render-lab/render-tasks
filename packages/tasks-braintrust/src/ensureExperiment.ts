import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type { EnsureExperimentInput, ExperimentDTO } from "./types.js";

/**
 * Raw implementation of braintrust.ensureExperiment. Find-or-create by the
 * stable `(projectId, name)` identity, so a replay under BRAINTRUST_RETRY
 * converges. If the caller asked for a specific base experiment but the existing
 * experiment was created against a different base, that is a conflicting
 * identity: throw rather than silently ignore the mismatch.
 */
export async function ensureExperimentImpl(
  ctx: TaskContext,
  input: EnsureExperimentInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<ExperimentDTO> {
  if (input.projectId.trim().length === 0) {
    throw new Error(
      "braintrust.ensureExperiment requires a non-blank projectId.",
    );
  }
  if (input.name.trim().length === 0) {
    throw new Error("braintrust.ensureExperiment requires a non-blank name.");
  }
  const experiment = await deps.braintrust.ensureExperiment(input);
  if (
    input.baseExperimentId !== undefined &&
    experiment.baseExperimentId !== input.baseExperimentId
  ) {
    throw new Error(
      `braintrust.ensureExperiment: experiment "${input.name}" already exists with base ` +
        `${JSON.stringify(experiment.baseExperimentId)}, which conflicts with the requested ` +
        `base ${JSON.stringify(input.baseExperimentId)}.`,
    );
  }
  return experiment;
}

/** Find or create an experiment by project and name. */
export const ensureExperiment = task(
  { name: "braintrust.ensureExperiment", retry: BRAINTRUST_RETRY },
  ensureExperimentImpl,
);
