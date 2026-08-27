import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { ReviewPRInput, ReviewResult } from "./types.js";

/** Raw implementation of github.reviewPR. Submits a PR review. */
export async function reviewPRImpl(
  ctx: TaskContext,
  input: ReviewPRInput,
  deps: GitHubDeps = defaultDeps,
): Promise<ReviewResult> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.reviewPR(
    owner,
    repo,
    input.number,
    input.event,
    input.body,
    input.comments,
  );
}

/** Submit an approve/request-changes/comment review, optionally with inline comments. */
export const reviewPR = task(
  { name: "github.reviewPR", retry: GITHUB_RETRY },
  reviewPRImpl,
);
