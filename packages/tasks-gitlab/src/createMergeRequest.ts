import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { CreateMergeRequestInput, MergeRequest } from "./types.js";

/** Raw implementation of gitlab.createMergeRequest. */
export async function createMergeRequestImpl(
  ctx: TaskContext,
  input: CreateMergeRequestInput,
  deps: GitLabDeps = defaultDeps,
): Promise<MergeRequest> {
  return deps.gitlab.createMergeRequest(input.project, {
    sourceBranch: input.sourceBranch,
    targetBranch: input.targetBranch,
    title: input.title,
    description: input.description,
  });
}

/** Open a new merge request in a project. */
export const createMergeRequest = task(
  { name: "gitlab.createMergeRequest", retry: GITLAB_RETRY },
  createMergeRequestImpl,
);
