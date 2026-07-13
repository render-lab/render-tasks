import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { ResumeServiceInput, ResumeServiceResult } from "./types.js";

/** Raw implementation of render.resumeService. */
export async function resumeServiceImpl(
  input: ResumeServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<ResumeServiceResult> {
  await deps.render.setSuspended(input.serviceId, false);
  return { serviceId: input.serviceId, suspended: false };
}

/** render.resumeService — resume a suspended service. Idempotent. */
export const resumeService = task(
  { name: "render.resumeService", retry: RENDER_RETRY },
  resumeServiceImpl,
);
