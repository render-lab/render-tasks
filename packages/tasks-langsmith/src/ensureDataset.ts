import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { DatasetDTO, EnsureDatasetInput } from "./types.js";

/**
 * Raw implementation of langsmith.ensureDataset. Find-or-create by exact name:
 * the port looks up the dataset by name and creates it only when absent, so a
 * replay under LANGSMITH_RETRY converges on the same dataset rather than
 * creating duplicates.
 */
export async function ensureDatasetImpl(
  ctx: TaskContext,
  input: EnsureDatasetInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<DatasetDTO> {
  if (input.name.trim().length === 0) {
    throw new Error("langsmith.ensureDataset requires a non-blank name.");
  }
  return deps.langsmith.ensureDataset(input);
}

/** Find or create a dataset by exact name. */
export const ensureDataset = task(
  { name: "langsmith.ensureDataset", retry: LANGSMITH_RETRY },
  ensureDatasetImpl,
);
