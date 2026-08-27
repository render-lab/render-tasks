import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_APPROVAL_RETRY } from "./retry.js";
import type { AwaitApprovalInput, AwaitApprovalResult } from "./types.js";

/**
 * Raw implementation of launchdarkly.awaitApproval. Poll-by-throwing: read the
 * approval request and decide from its review status. A failed execution status
 * and a declined review are distinct terminal errors a human should see rather
 * than a silent forever-retry; a pending review throws a progress error so the
 * fixed-interval durable retry re-polls; an approved review returns. The review
 * status switch is exhaustive.
 */
export async function awaitApprovalImpl(
  ctx: TaskContext,
  input: AwaitApprovalInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<AwaitApprovalResult> {
  const request = await deps.launchdarkly.getApprovalRequest(
    input.approvalRequestId,
  );
  if (request.status === "failed") {
    throw new Error(
      `LaunchDarkly approval request ${input.approvalRequestId} failed to apply.`,
    );
  }
  switch (request.reviewStatus) {
    case "approved":
      return {
        approvalRequestId: input.approvalRequestId,
        reviewStatus: "approved",
      };
    case "declined":
      throw new Error(
        `LaunchDarkly approval request ${input.approvalRequestId} was declined.`,
      );
    case "pending":
      throw new Error(
        `LaunchDarkly approval request ${input.approvalRequestId} is still pending.`,
      );
    default: {
      const exhaustive: never = request.reviewStatus;
      throw new Error(
        `Unknown LaunchDarkly approval review status: ${exhaustive}`,
      );
    }
  }
}

/** Block until an approval request is approved, or throw. */
export const awaitApproval = task(
  { name: "launchdarkly.awaitApproval", retry: LAUNCHDARKLY_APPROVAL_RETRY },
  awaitApprovalImpl,
);
