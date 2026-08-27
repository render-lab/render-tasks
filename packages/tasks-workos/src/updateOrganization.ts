import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type { OrganizationDTO, UpdateOrganizationInput } from "./types.js";
import { validateUpdateOrganizationInput } from "./validate.js";

/**
 * Raw impl of workos.updateOrganization. Rejects an empty patch, then sends the
 * absolute field set the caller supplied — a retry converges on the same state.
 */
export async function updateOrganizationImpl(
  ctx: TaskContext,
  input: UpdateOrganizationInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<OrganizationDTO> {
  validateUpdateOrganizationInput(input);
  return deps.workos.updateOrganization(input);
}

/**
 * Apply an absolute convergent patch. Retryable:
 * replaying the same patch produces the same organization state.
 */
export const updateOrganization = task(
  { name: "workos.updateOrganization", retry: WORKOS_RETRY },
  updateOrganizationImpl,
);
