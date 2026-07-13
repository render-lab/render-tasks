import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { SuspendServiceInput, SuspendServiceResult } from "./types.js";

/** Raw implementation of render.suspendService. */
export async function suspendServiceImpl(
  input: SuspendServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<SuspendServiceResult> {
  await deps.render.setSuspended(input.serviceId, true);
  return { serviceId: input.serviceId, suspended: true };
}

/** render.suspendService — suspend a service (cost/ops automation). Idempotent. */
export const suspendService = task(
  { name: "render.suspendService", retry: RENDER_RETRY },
  suspendServiceImpl,
);
