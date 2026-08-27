import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_READ_RETRY } from "./retry.js";
import type { GetPredictionInput, GetPredictionResult } from "./types.js";

/**
 * Raw implementation of replicate.getPrediction. A single read of the current
 * prediction state; transient-retryable (REPLICATE_READ_RETRY).
 */
export async function getPredictionImpl(
  ctx: TaskContext,
  input: GetPredictionInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<GetPredictionResult> {
  return { prediction: await deps.replicate.getPrediction(input.predictionId) };
}

/** Read a prediction's current state. */
export const getPrediction = task(
  { name: "replicate.getPrediction", retry: REPLICATE_READ_RETRY },
  getPredictionImpl,
);
