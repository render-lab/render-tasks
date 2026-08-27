import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type { DatasetDTO, EnsureDatasetInput } from "./types.js";

/**
 * Raw implementation of braintrust.ensureDataset. Find-or-create by the stable
 * `(projectId, name)` identity: the port reads the dataset back before creating,
 * so a replay under BRAINTRUST_RETRY converges instead of duplicating. Validates
 * that identity is present before delegating.
 */
export async function ensureDatasetImpl(
  ctx: TaskContext,
  input: EnsureDatasetInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<DatasetDTO> {
  if (input.projectId.trim().length === 0) {
    throw new Error("braintrust.ensureDataset requires a non-blank projectId.");
  }
  if (input.name.trim().length === 0) {
    throw new Error("braintrust.ensureDataset requires a non-blank name.");
  }
  return deps.braintrust.ensureDataset(input);
}

/** Find or create a dataset by project and name. */
export const ensureDataset = task(
  { name: "braintrust.ensureDataset", retry: BRAINTRUST_RETRY },
  ensureDatasetImpl,
);
