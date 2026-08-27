import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_NO_RETRY } from "./retry.js";
import type {
  CreateApprovalRequestInput,
  ApprovalRequestDTO,
} from "./types.js";

/**
 * Raw implementation of launchdarkly.createApprovalRequest. Requires at least
 * one flag instruction before the call — an approval request with no proposed
 * change is meaningless. Zero retries: creating an approval request has no
 * find-or-create identity, so a retry could open a duplicate request.
 * (Approvals and scheduled changes require a LaunchDarkly Enterprise plan.)
 */
export async function createApprovalRequestImpl(
  ctx: TaskContext,
  input: CreateApprovalRequestInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<ApprovalRequestDTO> {
  if (input.instructions.length === 0) {
    throw new Error(
      "launchdarkly.createApprovalRequest requires at least one instruction.",
    );
  }
  return deps.launchdarkly.createApprovalRequest(input);
}

/** Open an approval request for a flag change. */
export const createApprovalRequest = task(
  { name: "launchdarkly.createApprovalRequest", retry: LAUNCHDARKLY_NO_RETRY },
  createApprovalRequestImpl,
);
