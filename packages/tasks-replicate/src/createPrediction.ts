import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_NO_RETRY } from "./retry.js";
import type { CreatePredictionInput, CreatePredictionResult } from "./types.js";

/**
 * Raw implementation of replicate.createPrediction. Starts a new prediction and
 * returns its DTO. Zero retries (REPLICATE_NO_RETRY): a retried create would
 * spawn a second billable prediction, so a caller resumes via
 * getPrediction/awaitPrediction instead.
 */
export async function createPredictionImpl(
  ctx: TaskContext,
  input: CreatePredictionInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<CreatePredictionResult> {
  return { prediction: await deps.replicate.createPrediction(input) };
}

/** Start an async prediction. */
export const createPrediction = task(
  { name: "replicate.createPrediction", retry: REPLICATE_NO_RETRY },
  createPredictionImpl,
);
