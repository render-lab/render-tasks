import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { TriggerDeployInput, TriggerDeployResult } from "./types.js";

/** Raw implementation of render.triggerDeploy. */
export async function triggerDeployImpl(
  input: TriggerDeployInput,
  deps: RenderDeps = defaultDeps,
): Promise<TriggerDeployResult> {
  const deploy = await deps.render.triggerDeploy(input);
  return { serviceId: input.serviceId, deployId: deploy.id, status: deploy.status };
}

/**
 * render.triggerDeploy — kick a service deploy and return its id.
 *
 * Pair with `render.awaitDeploy` to durably wait for the result. Not idempotent:
 * see RENDER_RETRY's note on double-triggering.
 */
export const triggerDeploy = task(
  { name: "render.triggerDeploy", retry: RENDER_RETRY },
  triggerDeployImpl,
);
