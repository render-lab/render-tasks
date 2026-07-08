import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, parseRepo, type GitHubDeps } from "./client.js";
import { GITHUB_RETRY } from "./retry.js";
import type { DispatchResult, DispatchWorkflowInput } from "./types.js";

/** Raw implementation of github.dispatchWorkflow. Triggers a workflow_dispatch. */
export async function dispatchWorkflowImpl(
  input: DispatchWorkflowInput,
  deps: GitHubDeps = defaultDeps,
): Promise<DispatchResult> {
  const { owner, repo } = parseRepo(input.repo);
  return deps.github.dispatchWorkflow(
    owner,
    repo,
    input.workflowId,
    input.ref,
    input.inputs,
  );
}

/** github.dispatchWorkflow — trigger a GitHub Actions workflow run. */
export const dispatchWorkflow = task(
  { name: "github.dispatchWorkflow", retry: GITHUB_RETRY },
  dispatchWorkflowImpl,
);
