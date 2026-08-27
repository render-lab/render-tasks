import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_NO_RETRY } from "./retry.js";
import type { CreateOrganizationInput, OrganizationDTO } from "./types.js";

/** Raw impl of workos.createOrganization — a thin typed delegation to the port. */
export async function createOrganizationImpl(
  ctx: TaskContext,
  input: CreateOrganizationInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<OrganizationDTO> {
  return deps.workos.createOrganization(input);
}

/**
 * Create an organization. Zero retries: WorkOS
 * exposes no proven request idempotency key (`externalId` is not one), so a
 * retried attempt could create a second organization.
 */
export const createOrganization = task(
  { name: "workos.createOrganization", retry: WORKOS_NO_RETRY },
  createOrganizationImpl,
);
