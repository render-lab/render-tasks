import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { CommentInput, CommentResult } from "./types.js";

/** Raw implementation of gitlab.comment. */
export async function commentImpl(
  ctx: TaskContext,
  input: CommentInput,
  deps: GitLabDeps = defaultDeps,
): Promise<CommentResult> {
  const kind = input.kind ?? "issue";
  const { id } = await deps.gitlab.comment(
    input.project,
    kind,
    input.iid,
    input.body,
  );
  return { iid: input.iid, noteId: id };
}

/** Add a note to an issue or merge request. */
export const comment = task(
  { name: "gitlab.comment", retry: GITLAB_RETRY },
  commentImpl,
);
