import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { ScaleServiceInput, ScaleServiceResult } from "./types.js";

/** Raw implementation of render.scaleService. */
export async function scaleServiceImpl(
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
 * render.scaleService — set instance count and/or plan.
 *
 * Setting an absolute target is idempotent, so the durable retry is safe. Scale
 * up before a batch job and back down after.
 */
export const scaleService = task(
  { name: "render.scaleService", retry: RENDER_RETRY },
  scaleServiceImpl,
);
