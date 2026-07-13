import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { GetServiceInput, ServiceDTO } from "./types.js";

/** Raw implementation of render.getService. */
export async function getServiceImpl(
  input: GetServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<ServiceDTO> {
  return deps.render.getService(input.serviceId);
}

/** render.getService — minimal read to resolve ids / poll state. */
export const getService = task(
  { name: "render.getService", retry: RENDER_RETRY },
  getServiceImpl,
);
