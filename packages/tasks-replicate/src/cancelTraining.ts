import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_READ_RETRY } from "./retry.js";
import type { CancelTrainingInput, CancelTrainingResult } from "./types.js";

/**
 * Raw implementation of replicate.cancelTraining. Convergent cancel: the port
 * normalizes an already-terminal / missing training to its current state, so a
 * retried cancel returns the existing terminal object rather than failing.
 * Transient-retryable (REPLICATE_READ_RETRY).
 */
export async function cancelTrainingImpl(
  input: CancelTrainingInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<CancelTrainingResult> {
  return { training: await deps.replicate.cancelTraining(input.trainingId) };
}

/** replicate.cancelTraining — cancel a running training (idempotent). */
export const cancelTraining = task(
  { name: "replicate.cancelTraining", retry: REPLICATE_READ_RETRY },
  cancelTrainingImpl,
);
