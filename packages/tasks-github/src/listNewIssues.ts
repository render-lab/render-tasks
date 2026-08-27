import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { IssueDTO, ListNewIssuesInput } from "./types.js";

/** Raw implementation of github.listNewIssues. */
export async function listNewIssuesImpl(
  ctx: TaskContext,
  input: ListNewIssuesInput,
  deps: GitHubDeps = defaultDeps,
): Promise<IssueDTO[]> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.listIssues(owner, repo, input.sinceISO, input.limit ?? 50);
}

/** Open issues in a repo, newest first. */
export const listNewIssues = task(
  { name: "github.listNewIssues", retry: GITHUB_RETRY },
  listNewIssuesImpl,
);
