import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LinearDeps } from "./client.js";
import { LINEAR_RETRY } from "./retry.js";
import type { CommentInput, CommentResult } from "./types.js";

/** Raw implementation of linear.commentOnIssue. */
export async function commentOnIssueImpl(
  input: CommentInput,
  deps: LinearDeps = defaultDeps,
): Promise<CommentResult> {
  return deps.linear.commentOnIssue(input);
}

/** linear.commentOnIssue — add a comment to an issue. */
export const commentOnIssue = task(
  { name: "linear.commentOnIssue", retry: LINEAR_RETRY },
  commentOnIssueImpl,
);
