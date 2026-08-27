import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { CreateIssueInput, IssueDTO } from "./types.js";

/** Raw implementation of github.createIssue. Opens a new issue. */
export async function createIssueImpl(
  ctx: TaskContext,
  input: CreateIssueInput,
  deps: GitHubDeps = defaultDeps,
): Promise<IssueDTO> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.createIssue(owner, repo, {
    title: input.title,
    body: input.body,
    labels: input.labels,
    assignees: input.assignees,
  });
}

/** Open a new issue and return it as an IssueDTO. */
export const createIssue = task(
  { name: "github.createIssue", retry: GITHUB_RETRY },
  createIssueImpl,
);
