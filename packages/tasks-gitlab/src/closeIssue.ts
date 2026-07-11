import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { CloseIssueInput, CloseIssueResult } from "./types.js";

/** Raw implementation of gitlab.closeIssue. */
export async function closeIssueImpl(
  input: CloseIssueInput,
  deps: GitLabDeps = defaultDeps,
): Promise<CloseIssueResult> {
  return deps.gitlab.closeIssue(input.project, input.iid);
}

/** gitlab.closeIssue — close an open issue in a project. */
export const closeIssue = task(
  { name: "gitlab.closeIssue", retry: GITLAB_RETRY },
  closeIssueImpl,
);
