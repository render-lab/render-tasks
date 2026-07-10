import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { CommentOnIssueInput, CommentResult } from "./types.js";

/** Raw implementation of github.commentOnIssue. Adds a comment to an issue. */
export async function commentOnIssueImpl(
  input: CommentOnIssueInput,
  deps: GitHubDeps = defaultDeps,
): Promise<CommentResult> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.commentOnIssue(owner, repo, input.number, input.body);
}

/** github.commentOnIssue — add a comment to an issue (or PR). */
export const commentOnIssue = task(
  { name: "github.commentOnIssue", retry: GITHUB_RETRY },
  commentOnIssueImpl,
);
