import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { ScaleServiceInput, ScaleServiceResult } from "./types.js";

/** Raw implementation of render.scaleService. */
export async function scaleServiceImpl(
  ctx: TaskContext,
  input: ScaleServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<ScaleServiceResult> {
  if (input.numInstances === undefined && input.plan === undefined) {
    throw new Error("render.scaleService requires at least one of { numInstances, plan }.");
  }
  const { numInstances, plan } = await deps.render.scaleService(input);
  return { serviceId: input.serviceId, numInstances, plan };
}

/**
 * Set instance count and/or plan.
 *
 * Setting an absolute target is idempotent, so the retry is safe. Scale
 * up before a batch job and back down after.
 */
export const scaleService = task(
  { name: "render.scaleService", retry: RENDER_RETRY },
  scaleServiceImpl,
);
