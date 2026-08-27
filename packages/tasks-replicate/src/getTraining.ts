import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_READ_RETRY } from "./retry.js";
import type { GetTrainingInput, GetTrainingResult } from "./types.js";

/**
 * Raw implementation of replicate.getTraining. A single read of the current
 * training state; transient-retryable (REPLICATE_READ_RETRY).
 */
export async function getTrainingImpl(
  ctx: TaskContext,
  input: GetTrainingInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<GetTrainingResult> {
  return { training: await deps.replicate.getTraining(input.trainingId) };
}

/** Read a training's current state. */
export const getTraining = task(
  { name: "replicate.getTraining", retry: REPLICATE_READ_RETRY },
  getTrainingImpl,
);
