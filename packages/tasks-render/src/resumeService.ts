import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { ResumeServiceInput, ResumeServiceResult } from "./types.js";

/** Raw implementation of render.resumeService. */
export async function resumeServiceImpl(
  ctx: TaskContext,
  input: ResumeServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<ResumeServiceResult> {
  await deps.render.setSuspended(input.serviceId, false);
  return { serviceId: input.serviceId, suspended: false };
}

/** Resume a suspended service. Idempotent. */
export const resumeService = task(
  { name: "render.resumeService", retry: RENDER_RETRY },
  resumeServiceImpl,
);
