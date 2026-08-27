import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { StartReviewInput, StartReviewResult } from "./types.js";

/**
 * Raw implementation of langsmith.startReview. A convergent start operation:
 * ensure exactly one annotation queue by exact name, then assign the stable run
 * IDs. Re-running assigns the same runs to the same queue (the port normalizes a
 * "already queued" conflict to success), so it is replay-safe under
 * LANGSMITH_RETRY. Run IDs are de-duplicated to a unique, order-preserving set
 * before assignment. Bounded to 1..1000 runs per call.
 */
export async function startReviewImpl(
  ctx: TaskContext,
  input: StartReviewInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<StartReviewResult> {
  if (input.queueName.trim().length === 0) {
    throw new Error("langsmith.startReview requires a non-blank queueName.");
  }
  if (input.feedbackKeys.length < 1) {
    throw new Error(
      "langsmith.startReview requires at least one feedback key.",
    );
  }
  for (const key of input.feedbackKeys) {
    if (typeof key !== "string" || key.trim().length === 0) {
      throw new Error(
        "langsmith.startReview requires non-blank feedback keys.",
      );
    }
  }
  if (input.runIds.length < 1 || input.runIds.length > 1000) {
    throw new Error(
      "langsmith.startReview accepts 1 to 1000 run IDs per call.",
    );
  }
  const uniqueRunIds: string[] = [];
  const seen = new Set<string>();
  for (const runId of input.runIds) {
    if (typeof runId !== "string" || runId.trim().length === 0) {
      throw new Error("langsmith.startReview requires non-blank run IDs.");
    }
    if (seen.has(runId)) continue;
    seen.add(runId);
    uniqueRunIds.push(runId);
  }
  return deps.langsmith.startReview({ ...input, runIds: uniqueRunIds });
}

/** Ensure a review queue and assign stable run IDs. */
export const startReview = task(
  { name: "langsmith.startReview", retry: LANGSMITH_RETRY },
  startReviewImpl,
);
