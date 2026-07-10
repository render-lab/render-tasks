import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { GetIssueInput, IssueDTO } from "./types.js";

/** Raw implementation of github.getIssue. Fetches one issue by number. */
export async function getIssueImpl(
  input: GetIssueInput,
  deps: GitHubDeps = defaultDeps,
): Promise<IssueDTO> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.getIssue(owner, repo, input.number);
}

/** github.getIssue — fetch a single issue as an IssueDTO. */
export const getIssue = task(
  { name: "github.getIssue", retry: GITHUB_RETRY },
  getIssueImpl,
);
