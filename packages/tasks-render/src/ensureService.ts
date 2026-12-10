import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type RenderDeps } from "./client.js";
import { RENDER_RETRY } from "./retry.js";
import type { ProvisionServiceInput, ServiceDTO } from "./types.js";

/** Result of the Phase-1 find-or-create/reconcile — the service plus the deploy to await. */
export interface EnsureServiceResult {
  service: ServiceDTO;
  /** Id of the deploy to observe (the create's initial deploy, or the latest on find). */
  deployId: string | null;
  /** True when this call created the service (vs. found an existing one). */
  created: boolean;
}

/** Find or reconcile the service before its parent dispatches a read-only deploy check. */
export async function ensureServiceImpl(
  ctx: TaskContext,
  input: ProvisionServiceInput,
  deps: RenderDeps = defaultDeps,
): Promise<EnsureServiceResult> {
  return deps.render.ensureService(input);
}

/** Find-or-create a Render service by name (the provisioning Phase-1 subtask). */
export const ensureService = task(
  { name: "render.ensureService", retry: RENDER_RETRY },
  ensureServiceImpl,
);
