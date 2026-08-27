import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_NO_RETRY } from "./retry.js";
import type {
  ApplyApprovalRequestInput,
  ApplyApprovalRequestResult,
} from "./types.js";

/**
 * Raw implementation of launchdarkly.applyApprovalRequest. Zero retries: apply
 * has no recoverable operation identity, so a retried apply after an ambiguous
 * timeout could re-execute the change. Resume by polling status instead.
 */
export async function applyApprovalRequestImpl(
  ctx: TaskContext,
  input: ApplyApprovalRequestInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<ApplyApprovalRequestResult> {
  return deps.launchdarkly.applyApprovalRequest(input.approvalRequestId);
}

/** Execute an approved flag change. */
export const applyApprovalRequest = task(
  { name: "launchdarkly.applyApprovalRequest", retry: LAUNCHDARKLY_NO_RETRY },
  applyApprovalRequestImpl,
);
