import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_RETRY } from "./retry.js";
import type {
  GetApprovalRequestInput,
  ApprovalRequestDTO,
} from "./types.js";

/** Raw implementation of launchdarkly.getApprovalRequest — read one approval request. */
export async function getApprovalRequestImpl(
  ctx: TaskContext,
  input: GetApprovalRequestInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<ApprovalRequestDTO> {
  return deps.launchdarkly.getApprovalRequest(input.approvalRequestId);
}

/** Read an approval request's review and execution status. */
export const getApprovalRequest = task(
  { name: "launchdarkly.getApprovalRequest", retry: LAUNCHDARKLY_RETRY },
  getApprovalRequestImpl,
);
