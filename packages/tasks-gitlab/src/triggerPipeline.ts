import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GitLabDeps } from "./client.js";
import { GITLAB_RETRY } from "./retry.js";
import type { Pipeline, TriggerPipelineInput } from "./types.js";

/** Raw implementation of gitlab.triggerPipeline. */
export async function triggerPipelineImpl(
  input: TriggerPipelineInput,
  deps: GitLabDeps = defaultDeps,
): Promise<Pipeline> {
  return deps.gitlab.triggerPipeline(input.project, input.ref);
}

/** gitlab.triggerPipeline — start a new pipeline on a branch or tag. */
export const triggerPipeline = task(
  { name: "gitlab.triggerPipeline", retry: GITLAB_RETRY },
  triggerPipelineImpl,
);
