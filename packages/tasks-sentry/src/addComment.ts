import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SentryDeps } from "./client.js";
import { SENTRY_RETRY } from "./retry.js";
import type { AddCommentInput, CommentResult } from "./types.js";

/** Raw implementation of sentry.addComment. */
export async function addCommentImpl(
  ctx: TaskContext,
  input: AddCommentInput,
  deps: SentryDeps = defaultDeps,
): Promise<CommentResult> {
  return deps.sentry.addComment(input.issueId, input.text);
}

/** Post a note on an issue's activity feed. */
export const addComment = task(
  { name: "sentry.addComment", retry: SENTRY_RETRY },
  addCommentImpl,
);
