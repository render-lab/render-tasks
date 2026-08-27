import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { CommitFileInput, CommitFileResult } from "./types.js";

/**
 * Raw implementation of github.commitFile — create or update a file in a
 * single commit. If no blob `sha` is supplied, the port looks up the existing
 * file's SHA first so an update doesn't 409 (and a missing file falls through
 * to a create).
 */
export async function commitFileImpl(
  ctx: TaskContext,
  input: CommitFileInput,
  deps: GitHubDeps = defaultDeps,
): Promise<CommitFileResult> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.commitFile(owner, repo, {
    path: input.path,
    content: input.content,
    message: input.message,
    branch: input.branch,
    sha: input.sha,
  });
}

/** Create or update a file in one commit. */
export const commitFile = task(
  { name: "github.commitFile", retry: GITHUB_RETRY },
  commitFileImpl,
);
