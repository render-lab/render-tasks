import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { GetPipelineStatusInput, Pipeline } from "./types.js";

/** Raw implementation of gitlab.getPipelineStatus. */
export async function getPipelineStatusImpl(
  ctx: TaskContext,
  input: GetPipelineStatusInput,
  deps: GitLabDeps = defaultDeps,
): Promise<Pipeline> {
  return deps.gitlab.getPipelineStatus(input.project, input.id);
}

/** Fetch a single pipeline by id. */
export const getPipelineStatus = task(
  { name: "gitlab.getPipelineStatus", retry: GITLAB_RETRY },
  getPipelineStatusImpl,
);
