// @render-lab/tasks-github — durable GitHub tasks.
//
// Importing this module registers the github.* tasks (listNewIssues,
// applyLabels, openPR, reviewPR, mergeWhenGreen, dispatchWorkflow, searchCode)
// with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  parseRepo,
  isPullRequest,
  toIssueDTO,
  combineChecksState,
  octokitPort,
  defaultDeps,
  type GitHubPort,
  type GitHubDeps,
  type ChecksState,
} from "./client.js";
export { GITHUB_RETRY } from "./retry.js";
export { listNewIssues, listNewIssuesImpl } from "./listNewIssues.js";
export { applyLabels, applyLabelsImpl } from "./applyLabels.js";
export { openPR, openPRImpl } from "./openPR.js";
export { reviewPR, reviewPRImpl } from "./reviewPR.js";
export { mergeWhenGreen, mergeWhenGreenImpl } from "./mergeWhenGreen.js";
export { dispatchWorkflow, dispatchWorkflowImpl } from "./dispatchWorkflow.js";
export { searchCode, searchCodeImpl } from "./searchCode.js";
