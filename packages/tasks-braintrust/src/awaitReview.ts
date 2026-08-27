import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_REVIEW_RETRY } from "./retry.js";
import type { AwaitReviewInput, ReviewProgressDTO } from "./types.js";

/**
 * Raw implementation of braintrust.awaitReview — a durable human-review wait.
 *
 * SDK 0.6.0 has no native sleep/await, so this is a poll-with-retry: it reads
 * review progress once per attempt and throws while the review is still pending
 * so the fixed-interval BRAINTRUST_REVIEW_RETRY (every 30s, up to seven days)
 * re-runs it. It returns only once the review is `complete` and, when
 * `minimumReviewed` is set, at least that many rows have been reviewed.
 */
export async function awaitReviewImpl(
  ctx: TaskContext,
  input: AwaitReviewInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<ReviewProgressDTO> {
  const minimumReviewed = input.minimumReviewed;
  return pollUntil(async () => {
    const progress = await deps.braintrust.getReviewProgress({
      experimentId: input.experimentId,
      scoreKey: input.scoreKey,
    });
    const meetsMinimum =
      minimumReviewed === undefined || progress.reviewed >= minimumReviewed;
    return progress.complete && meetsMinimum ? progress : null;
  }, `Braintrust review of experiment "${input.experimentId}" for score "${input.scoreKey}" is still pending.`);
}

/** Block until human review is complete. */
export const awaitReview = task(
  { name: "braintrust.awaitReview", retry: BRAINTRUST_REVIEW_RETRY },
  awaitReviewImpl,
);
