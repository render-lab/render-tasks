import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_REVIEW_RETRY } from "./retry.js";
import type { AwaitReviewInput, ReviewProgressDTO } from "./types.js";

/**
 * Raw implementation of langsmith.awaitReview — a durable human-review wait.
 *
 * SDK 0.6.0 has no native sleep/await, so this is a poll-with-retry: it reads
 * review progress once per attempt and throws while any run is still missing a
 * required feedback key, so the fixed-interval LANGSMITH_REVIEW_RETRY (every
 * 30s, up to seven days) re-runs it. It returns only once every requested
 * feedback key exists for every requested run.
 */
export async function awaitReviewImpl(
  ctx: TaskContext,
  input: AwaitReviewInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<ReviewProgressDTO> {
  return pollUntil(async () => {
    const progress = await deps.langsmith.getReviewProgress(input);
    return progress.complete ? progress : null;
  }, `LangSmith review of queue "${input.queueId}" is still pending: not every run has all required feedback keys.`);
}

/** Block until every run is fully reviewed. */
export const awaitReview = task(
  { name: "langsmith.awaitReview", retry: LANGSMITH_REVIEW_RETRY },
  awaitReviewImpl,
);
