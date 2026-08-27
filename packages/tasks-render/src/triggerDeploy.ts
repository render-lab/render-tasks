import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { TriggerDeployInput, TriggerDeployResult } from "./types.js";

/** Raw implementation of render.triggerDeploy. */
export async function triggerDeployImpl(
  ctx: TaskContext,
  input: TriggerDeployInput,
  deps: RenderDeps = defaultDeps,
): Promise<TriggerDeployResult> {
  const deploy = await deps.render.triggerDeploy(input);
  return { serviceId: input.serviceId, deployId: deploy.id, status: deploy.status };
}

/**
 * Kick a service deploy and return its id.
 *
 * Pair with `render.awaitDeploy` to wait for the result. Not idempotent:
 * see RENDER_RETRY's note on double-triggering.
 */
export const triggerDeploy = task(
  { name: "render.triggerDeploy", retry: RENDER_RETRY },
  triggerDeployImpl,
);
