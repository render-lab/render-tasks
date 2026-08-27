import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BraintrustDeps } from "./client.js";
import { BRAINTRUST_RETRY } from "./retry.js";
import type { AddFeedbackInput, AddFeedbackResult } from "./types.js";

/**
 * Raw implementation of braintrust.addFeedback. Treats the tuple
 * `(experimentId, rowId, scoreKey)` as a convergent update — re-applying the
 * same scores/comment is idempotent, so it uses BRAINTRUST_RETRY. Rejects an
 * empty feedback payload (no scores and no comment) since it carries nothing to
 * apply.
 */
export async function addFeedbackImpl(
  ctx: TaskContext,
  input: AddFeedbackInput,
  deps: BraintrustDeps = defaultDeps,
): Promise<AddFeedbackResult> {
  const hasScores =
    input.scores !== undefined && Object.keys(input.scores).length > 0;
  const hasComment = input.comment !== undefined && input.comment.length > 0;
  if (!hasScores && !hasComment) {
    throw new Error(
      "braintrust.addFeedback requires at least one score or a comment.",
    );
  }
  await deps.braintrust.addFeedback(input);
  return {
    experimentId: input.experimentId,
    rowId: input.rowId,
    applied: true,
  };
}

/** Apply scores/comment to one stable experiment row. */
export const addFeedback = task(
  { name: "braintrust.addFeedback", retry: BRAINTRUST_RETRY },
  addFeedbackImpl,
);
