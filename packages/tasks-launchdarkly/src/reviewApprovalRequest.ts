import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type LaunchDarklyDeps } from "./client.js";
import { LAUNCHDARKLY_NO_RETRY } from "./retry.js";
import type {
  ReviewApprovalRequestInput,
  ApprovalRequestDTO,
} from "./types.js";

/**
 * Raw implementation of launchdarkly.reviewApprovalRequest. A `comment` review
 * with no comment text carries no information, so it is rejected before the
 * call. Zero retries: each review is appended, so repeating one duplicates it.
 */
export async function reviewApprovalRequestImpl(
  input: ReviewApprovalRequestInput,
  deps: LaunchDarklyDeps = defaultDeps,
): Promise<ApprovalRequestDTO> {
  if (
    input.kind === "comment" &&
    (input.comment === undefined || input.comment.trim() === "")
  ) {
    throw new Error(
      "launchdarkly.reviewApprovalRequest requires a comment when kind is \"comment\".",
    );
  }
  return deps.launchdarkly.reviewApprovalRequest(input);
}

/** launchdarkly.reviewApprovalRequest — approve, decline, or comment on a request. */
export const reviewApprovalRequest = task(
  { name: "launchdarkly.reviewApprovalRequest", retry: LAUNCHDARKLY_NO_RETRY },
  reviewApprovalRequestImpl,
);
