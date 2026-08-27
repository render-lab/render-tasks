import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_NO_RETRY } from "./retry.js";
import type { CreateTrainingInput, CreateTrainingResult } from "./types.js";

/**
 * Raw implementation of replicate.createTraining. Starts a new fine-tune and
 * returns its DTO. Zero retries (REPLICATE_NO_RETRY): a retried create would
 * spawn a second billable training run, so a caller resumes via
 * getTraining/awaitTraining instead.
 */
export async function createTrainingImpl(
  ctx: TaskContext,
  input: CreateTrainingInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<CreateTrainingResult> {
  return { training: await deps.replicate.createTraining(input) };
}

/** Start an async training run. */
export const createTraining = task(
  { name: "replicate.createTraining", retry: REPLICATE_NO_RETRY },
  createTrainingImpl,
);
