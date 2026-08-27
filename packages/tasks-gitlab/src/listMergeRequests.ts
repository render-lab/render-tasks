import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { ListMergeRequestsInput, MergeRequest } from "./types.js";

/** Raw implementation of gitlab.listMergeRequests. */
export async function listMergeRequestsImpl(
  ctx: TaskContext,
  input: ListMergeRequestsInput,
  deps: GitLabDeps = defaultDeps,
): Promise<MergeRequest[]> {
  return deps.gitlab.listMergeRequests(input.project, input.state, input.limit);
}

/** List a project's merge requests. */
export const listMergeRequests = task(
  { name: "gitlab.listMergeRequests", retry: GITLAB_RETRY },
  listMergeRequestsImpl,
);
