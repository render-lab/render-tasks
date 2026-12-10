import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { PROVISION_RETRY } from "./retry.js";
import type { GetServiceInput } from "./types.js";

/** Read the first available deploy ID for a service whose creation returned no ID. */
export async function awaitInitialDeployIdImpl(
  ctx: TaskContext,
  input: GetServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<string> {
  if (!deps.render.getLatestDeployId) throw new Error("The Render port must provide getLatestDeployId.");
  const id = await deps.render.getLatestDeployId(input.serviceId);
  if (!id) throw new Error(`Service "${input.serviceId}" still deploying (no deploy yet)`);
  return id;
}

/** Find the deploy ID for a newly created service before polling its status. */
export const awaitInitialDeployId = task(
  { name: "render.awaitInitialDeployId", retry: PROVISION_RETRY },
  awaitInitialDeployIdImpl,
);
