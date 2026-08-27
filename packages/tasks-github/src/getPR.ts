import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { GetPRInput, PullRequestDetailDTO } from "./types.js";

/** Raw implementation of github.getPR. Fetches a pull request by number. */
export async function getPRImpl(
  ctx: TaskContext,
  input: GetPRInput,
  deps: GitHubDeps = defaultDeps,
): Promise<PullRequestDetailDTO> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.getPR(owner, repo, input.number);
}

/** Fetch a PR's state, head/base, mergeable, and draft flags. */
export const getPR = task(
  { name: "github.getPR", retry: GITHUB_RETRY },
  getPRImpl,
);
