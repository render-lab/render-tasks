import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { GetIssueInput, Issue } from "./types.js";

/** Raw implementation of gitlab.getIssue. */
export async function getIssueImpl(
  ctx: TaskContext,
  input: GetIssueInput,
  deps: GitLabDeps = defaultDeps,
): Promise<Issue> {
  return deps.gitlab.getIssue(input.project, input.iid);
}

/** Fetch a single issue by iid. */
export const getIssue = task(
  { name: "gitlab.getIssue", retry: GITLAB_RETRY },
  getIssueImpl,
);
