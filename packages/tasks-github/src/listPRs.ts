import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { ListPRsInput, PullRequestDTO } from "./types.js";

/**
 * Raw implementation of github.listPRs. `head` filters by head branch name
 * (scoped to the repo owner), which is how you find the PR a branch opened.
 */
export async function listPRsImpl(
  ctx: TaskContext,
  input: ListPRsInput,
  deps: GitHubDeps = defaultDeps,
): Promise<PullRequestDTO[]> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.listPRs(owner, repo, {
    head: input.head,
    base: input.base,
    state: input.state,
    limit: input.limit,
  });
}

/** List pull requests, filterable by head branch, base branch, and state. */
export const listPRs = task({ name: "github.listPRs", retry: GITHUB_RETRY }, listPRsImpl);
