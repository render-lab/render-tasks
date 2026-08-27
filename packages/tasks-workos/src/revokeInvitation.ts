import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type WorkOSDeps } from "./client.js";
import { WORKOS_RETRY } from "./retry.js";
import type { RevokeInvitationInput, RevokeInvitationResult } from "./types.js";

/**
 * Raw impl of workos.revokeInvitation. The port normalizes both "already
 * revoked" and a `404` (invitation gone) to a terminal state, so this maps
 * either outcome to `{ revoked: true }`. Repeated revoke is convergent.
 */
export async function revokeInvitationImpl(
  ctx: TaskContext,
  input: RevokeInvitationInput,
  deps: WorkOSDeps = defaultDeps,
): Promise<RevokeInvitationResult> {
  const status = await deps.workos.revokeInvitation(input.invitationId);
  switch (status) {
    case "revoked":
    case "absent":
      return { invitationId: input.invitationId, revoked: true };
    default: {
      const exhaustive: never = status;
      throw new Error(`Unknown WorkOS revoke status: ${exhaustive}`);
    }
  }
}

/**
 * Revoke an invitation. Retryable: a repeated revoke
 * normalizes an already-terminal or absent invitation to success.
 */
export const revokeInvitation = task(
  { name: "workos.revokeInvitation", retry: WORKOS_RETRY },
  revokeInvitationImpl,
);
