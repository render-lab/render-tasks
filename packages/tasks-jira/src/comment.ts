import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type JiraDeps } from "./client.js";
import { JIRA_RETRY } from "./retry.js";
import type { CommentInput, CommentResult } from "./types.js";

/** Raw implementation of jira.comment. */
export async function commentImpl(
  ctx: TaskContext,
  input: CommentInput,
  deps: JiraDeps = defaultDeps,
): Promise<CommentResult> {
  const { id } = await deps.jira.comment(input.issueKey, input.body);
  return { issueKey: input.issueKey, commentId: id };
}

/** Add a comment to an issue (body converted to ADF). */
export const comment = task(
  { name: "jira.comment", retry: JIRA_RETRY },
  commentImpl,
);
