import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { AWAIT_DEPLOY_RETRY } from "./retry.js";
import { classifyDeploy, type AwaitDeployInput, type AwaitDeployResult } from "./types.js";

export async function awaitDeployImpl(
  ctx: TaskContext,
  input: AwaitDeployInput,
  deps: RenderDeps = defaultDeps,
): Promise<AwaitDeployResult> {
  const { status } = await deps.render.getDeploy(input.serviceId, input.deployId);
  const state = classifyDeploy(status);
  if (state === "wait") throw new Error(`Deploy ${input.deployId} still in progress (${status})`);
  if (state === "fail" && !input.returnOnFailure) {
    throw new Error(`Deploy ${input.deployId} failed (${status})`);
  }
  return { serviceId: input.serviceId, deployId: input.deployId, status, live: state === "done" };
}

/** Poll until a deploy is live (or fail loudly). */
export const awaitDeploy = task(
  { name: "render.awaitDeploy", retry: AWAIT_DEPLOY_RETRY },
  awaitDeployImpl,
);
