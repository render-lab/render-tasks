import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_READ_RETRY } from "./retry.js";
import type { CancelPredictionInput, CancelPredictionResult } from "./types.js";

/**
 * Raw implementation of replicate.cancelPrediction. Convergent cancel: the port
 * normalizes an already-terminal / missing prediction to its current state, so
 * a retried cancel returns the existing terminal object rather than failing.
 * Transient-retryable (REPLICATE_READ_RETRY).
 */
export async function cancelPredictionImpl(
  ctx: TaskContext,
  input: CancelPredictionInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<CancelPredictionResult> {
  return { prediction: await deps.replicate.cancelPrediction(input.predictionId) };
}

/** Cancel a running prediction (idempotent). */
export const cancelPrediction = task(
  { name: "replicate.cancelPrediction", retry: REPLICATE_READ_RETRY },
  cancelPredictionImpl,
);
