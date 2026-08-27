import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollGate } from "@render-lab/tasks-core";
import { defaultDeps, type RenderDeps } from "./client.js";
import { AWAIT_DEPLOY_RETRY } from "./retry.js";
import { classifyDeploy, type AwaitDeployInput, type AwaitDeployResult } from "./types.js";

/**
 * Raw implementation of render.awaitDeploy — a durable poll-with-retry.
 *
 * SDK 0.6.0 has no native await, so this "waits" by throwing while the deploy is
 * still building/updating; the durable AWAIT_DEPLOY_RETRY re-runs it until the
 * deploy is `live` (→ return) or reaches a failure terminal (→ throw a distinct
 * error so a human is alerted rather than the deploy silently never resolving).
 */
export async function awaitDeployImpl(
  ctx: TaskContext,
  input: AwaitDeployInput,
  deps: RenderDeps = defaultDeps,
): Promise<AwaitDeployResult> {
  let status = "created";
  await pollGate({
    state: async () => {
      const deploy = await deps.render.getDeploy(input.serviceId, input.deployId);
      status = deploy.status;
      return classifyDeploy(status);
    },
    onDone: async () => undefined,
    waitMessage: `Deploy ${input.deployId} still in progress (${status})`,
    failMessage: `Deploy ${input.deployId} failed (${status})`,
  });
  return {
    serviceId: input.serviceId,
    deployId: input.deployId,
    status: status as AwaitDeployResult["status"],
    live: true,
  };
}

/** Poll until a deploy is live (or fail loudly). */
export const awaitDeploy = task(
  { name: "render.awaitDeploy", retry: AWAIT_DEPLOY_RETRY },
  awaitDeployImpl,
);
