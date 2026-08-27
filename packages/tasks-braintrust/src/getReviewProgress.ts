import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type {
  GetReviewProgressInput,
  ReviewProgressDTO,
} from "./types.js";

/**
 * Raw implementation of braintrust.getReviewProgress. Read-only and
 * replay-safe (BRAINTRUST_RETRY). The port derives `reviewed`, `total`,
 * `pending`, and `complete` from a parameterized BTQL query that counts only
 * root rows; `complete` is `total > 0 && reviewed >= total`.
 */
export async function getReviewProgressImpl(
  ctx: TaskContext,
  input: GetReviewProgressInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<ReviewProgressDTO> {
  if (input.experimentId.trim().length === 0) {
    throw new Error(
      "braintrust.getReviewProgress requires a non-blank experimentId.",
    );
  }
  if (input.scoreKey.trim().length === 0) {
    throw new Error(
      "braintrust.getReviewProgress requires a non-blank scoreKey.",
    );
  }
  return deps.braintrust.getReviewProgress(input);
}

/** Read human-review progress for an experiment. */
export const getReviewProgress = task(
  { name: "braintrust.getReviewProgress", retry: BRAINTRUST_RETRY },
  getReviewProgressImpl,
);
