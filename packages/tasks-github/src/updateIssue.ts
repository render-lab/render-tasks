import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { IssueDTO, UpdateIssueInput } from "./types.js";

/**
 * Raw implementation of github.updateIssue. Updates an issue's state, body,
 * assignees, and/or labels; only the provided fields are changed.
 */
export async function updateIssueImpl(
  ctx: TaskContext,
  input: UpdateIssueInput,
  deps: GitHubDeps = defaultDeps,
): Promise<IssueDTO> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.updateIssue(owner, repo, input.number, {
    state: input.state,
    body: input.body,
    assignees: input.assignees,
    labels: input.labels,
  });
}

/** Patch an issue's state/body/assignees/labels. */
export const updateIssue = task(
  { name: "github.updateIssue", retry: GITHUB_RETRY },
  updateIssueImpl,
);
