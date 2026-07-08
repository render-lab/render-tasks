// @render-lab/tasks-linear — durable Linear tasks.
//
// Importing this module registers linear.createIssue, linear.moveIssue,
// linear.commentOnIssue, linear.listCycleIssues, and linear.linkPR with the
// Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  linearSdkPort,
  defaultDeps,
  type LinearPort,
  type LinearDeps,
} from "./client.js";
export { LINEAR_RETRY } from "./retry.js";
export { createIssue, createIssueImpl } from "./createIssue.js";
export { moveIssue, moveIssueImpl } from "./moveIssue.js";
export { commentOnIssue, commentOnIssueImpl } from "./commentOnIssue.js";
export { listCycleIssues, listCycleIssuesImpl } from "./listCycleIssues.js";
export { linkPR, linkPRImpl } from "./linkPR.js";
