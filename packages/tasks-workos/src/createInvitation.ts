import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_NO_RETRY } from "./retry.js";
import type { CreateInvitationInput, InvitationDTO } from "./types.js";

/** Raw impl of workos.createInvitation — a thin typed delegation to the port. */
export async function createInvitationImpl(
  ctx: TaskContext,
  input: CreateInvitationInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<InvitationDTO> {
  return deps.workos.createInvitation(input);
}

/**
 * Invite a user. Zero retries: a retried attempt could
 * send a duplicate invitation email.
 */
export const createInvitation = task(
  { name: "workos.createInvitation", retry: WORKOS_NO_RETRY },
  createInvitationImpl,
);
