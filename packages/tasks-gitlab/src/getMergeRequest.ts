import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { GetMergeRequestInput, MergeRequest } from "./types.js";

/** Raw implementation of gitlab.getMergeRequest. */
export async function getMergeRequestImpl(
  ctx: TaskContext,
  input: GetMergeRequestInput,
  deps: GitLabDeps = defaultDeps,
): Promise<MergeRequest> {
  return deps.gitlab.getMergeRequest(input.project, input.iid);
}

/** Fetch a single merge request by iid. */
export const getMergeRequest = task(
  { name: "gitlab.getMergeRequest", retry: GITLAB_RETRY },
  getMergeRequestImpl,
);
