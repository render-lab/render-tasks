import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_AWAIT_TRAINING_RETRY } from "./retry.js";
import type { AwaitTrainingInput, AwaitTrainingResult } from "./types.js";

/**
 * Raw implementation of replicate.awaitTraining. Poll-by-throwing: throw a
 * progress error while the training is `starting`/`processing` so the
 * fixed-interval durable retry re-polls; throw a terminal error for
 * `failed`/`canceled` so a failure is never retried as ordinary progress;
 * return only the succeeded state. Status handling is exhaustive.
 */
export async function awaitTrainingImpl(
  ctx: TaskContext,
  input: AwaitTrainingInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<AwaitTrainingResult> {
  const training = await deps.replicate.getTraining(input.trainingId);
  switch (training.status) {
    case "succeeded":
      return { training };
    case "starting":
    case "processing":
      throw new Error(`Training ${training.trainingId} is still running.`);
    case "failed":
      throw new Error(
        `Training ${training.trainingId} failed: ${training.error ?? "unknown error"}`,
      );
    case "canceled":
      throw new Error(`Training ${training.trainingId} was canceled.`);
    default: {
      const exhaustive: never = training.status;
      throw new Error(`Unhandled training status: ${exhaustive}`);
    }
  }
}

/** Block until a training succeeds, or throw. */
export const awaitTraining = task(
  { name: "replicate.awaitTraining", retry: REPLICATE_AWAIT_TRAINING_RETRY },
  awaitTrainingImpl,
);
