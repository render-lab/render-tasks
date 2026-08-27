import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LangSmithDeps } from "./client.js";
import { LANGSMITH_RETRY } from "./retry.js";
import type { AddFeedbackInput, AddFeedbackResult } from "./types.js";

/**
 * Raw implementation of langsmith.addFeedback. The caller supplies a stable
 * `feedbackId`, so the `(feedbackId, runId, key)` tuple is a convergent update:
 * a replay under LANGSMITH_RETRY overwrites the same feedback record rather than
 * appending a duplicate. A feedback item must carry a `score` or a `value`, and
 * a `score`, when present, must be in `[0, 1]`.
 */
export async function addFeedbackImpl(
  ctx: TaskContext,
  input: AddFeedbackInput,
  deps: LangSmithDeps = defaultDeps,
): Promise<AddFeedbackResult> {
  if (input.feedbackId.trim().length === 0) {
    throw new Error("langsmith.addFeedback requires a non-blank feedbackId.");
  }
  if (input.runId.trim().length === 0) {
    throw new Error("langsmith.addFeedback requires a non-blank runId.");
  }
  if (input.key.trim().length === 0) {
    throw new Error("langsmith.addFeedback requires a non-blank key.");
  }
  if (input.score === undefined && input.value === undefined) {
    throw new Error(
      "langsmith.addFeedback requires a score or a value.",
    );
  }
  if (input.score !== undefined && (input.score < 0 || input.score > 1)) {
    throw new Error("langsmith.addFeedback score must be in [0, 1].");
  }
  await deps.langsmith.addFeedback(input);
  return { feedbackId: input.feedbackId, runId: input.runId, applied: true };
}

/** Attach a score/comment to a run by stable feedback id. */
export const addFeedback = task(
  { name: "langsmith.addFeedback", retry: LANGSMITH_RETRY },
  addFeedbackImpl,
);
