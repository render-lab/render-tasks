// @render-lab/tasks-launchdarkly — durable LaunchDarkly tasks.
//
// Importing this module registers the launchdarkly.* tasks (createFlag, getFlag,
// setFlagEnabled, setFlagRollout, addFlagTarget, removeFlagTarget,
// createApprovalRequest, getApprovalRequest, reviewApprovalRequest,
// awaitApproval, applyApprovalRequest, scheduleFlagChange) with the Workflows
// TaskRegistry as a side effect. The `./webhooks` subpath is registration-free
// and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  launchdarklyFetchPort,
  defaultDeps,
  type LaunchDarklyPort,
  type LaunchDarklyDeps,
  type LaunchDarklyFetchPortOptions,
  type FetchLike,
} from "./client.js";
export {
  LAUNCHDARKLY_RETRY,
  LAUNCHDARKLY_NO_RETRY,
  LAUNCHDARKLY_APPROVAL_RETRY,
} from "./retry.js";
export { createFlag, createFlagImpl } from "./createFlag.js";
export { getFlag, getFlagImpl } from "./getFlag.js";
export { setFlagEnabled, setFlagEnabledImpl } from "./setFlagEnabled.js";
export { setFlagRollout, setFlagRolloutImpl, validateRollout } from "./setFlagRollout.js";
export { addFlagTarget, addFlagTargetImpl } from "./addFlagTarget.js";
export { removeFlagTarget, removeFlagTargetImpl } from "./removeFlagTarget.js";
export {
  createApprovalRequest,
  createApprovalRequestImpl,
} from "./createApprovalRequest.js";
export {
  getApprovalRequest,
  getApprovalRequestImpl,
} from "./getApprovalRequest.js";
export {
  reviewApprovalRequest,
  reviewApprovalRequestImpl,
} from "./reviewApprovalRequest.js";
export { awaitApproval, awaitApprovalImpl } from "./awaitApproval.js";
export {
  applyApprovalRequest,
  applyApprovalRequestImpl,
} from "./applyApprovalRequest.js";
export { scheduleFlagChange, scheduleFlagChangeImpl } from "./scheduleFlagChange.js";
