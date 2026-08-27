import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_READ_RETRY } from "./retry.js";
import type { GetModelInput, GetModelResult } from "./types.js";

/**
 * Raw implementation of replicate.getModel. A single read of a model's metadata
 * and latest version; transient-retryable (REPLICATE_READ_RETRY).
 */
export async function getModelImpl(
  ctx: TaskContext,
  input: GetModelInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<GetModelResult> {
  return { model: await deps.replicate.getModel(input.owner, input.name) };
}

/** Read a model's metadata and latest version. */
export const getModel = task(
  { name: "replicate.getModel", retry: REPLICATE_READ_RETRY },
  getModelImpl,
);
