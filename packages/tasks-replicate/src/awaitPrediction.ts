import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_AWAIT_PREDICTION_RETRY } from "./retry.js";
import type { AwaitPredictionInput, AwaitPredictionResult } from "./types.js";

/**
 * Raw implementation of replicate.awaitPrediction. Poll-by-throwing: throw a
 * progress error while the prediction is `starting`/`processing` so the
 * fixed-interval durable retry re-polls; throw a terminal error for
 * `failed`/`canceled` so a failure is never retried as ordinary progress;
 * return only the succeeded state. Status handling is exhaustive.
 */
export async function awaitPredictionImpl(
  ctx: TaskContext,
  input: AwaitPredictionInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<AwaitPredictionResult> {
  const prediction = await deps.replicate.getPrediction(input.predictionId);
  switch (prediction.status) {
    case "succeeded":
      return { prediction };
    case "starting":
    case "processing":
      throw new Error(
        `Prediction ${prediction.predictionId} is still running.`,
      );
    case "failed":
      throw new Error(
        `Prediction ${prediction.predictionId} failed: ${prediction.error ?? "unknown error"}`,
      );
    case "canceled":
      throw new Error(`Prediction ${prediction.predictionId} was canceled.`);
    default: {
      const exhaustive: never = prediction.status;
      throw new Error(`Unhandled prediction status: ${exhaustive}`);
    }
  }
}

/** Block until a prediction succeeds, or throw. */
export const awaitPrediction = task(
  { name: "replicate.awaitPrediction", retry: REPLICATE_AWAIT_PREDICTION_RETRY },
  awaitPredictionImpl,
);
