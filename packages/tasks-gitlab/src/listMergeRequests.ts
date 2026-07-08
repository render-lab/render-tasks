import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { ListMergeRequestsInput, MergeRequest } from "./types.js";

/** Raw implementation of gitlab.listMergeRequests. */
export async function listMergeRequestsImpl(
  input: ListMergeRequestsInput,
  deps: GitLabDeps = defaultDeps,
): Promise<MergeRequest[]> {
  return deps.gitlab.listMergeRequests(input.project, input.state, input.limit);
}

/** gitlab.listMergeRequests — list a project's merge requests. */
export const listMergeRequests = task(
  { name: "gitlab.listMergeRequests", retry: GITLAB_RETRY },
  listMergeRequestsImpl,
);
