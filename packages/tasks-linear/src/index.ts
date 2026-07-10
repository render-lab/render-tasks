// @render-lab/tasks-linear — durable Linear tasks.
//
// Importing this module registers linear.createIssue, linear.moveIssue,
// linear.commentOnIssue, linear.listCycleIssues, linear.linkPR,
// linear.getIssue, linear.searchIssues, linear.assignIssue, linear.setPriority,
// linear.addLabel, linear.listTeams, and linear.createProject with the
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
export { getIssue, getIssueImpl } from "./getIssue.js";
export { searchIssues, searchIssuesImpl } from "./searchIssues.js";
export { assignIssue, assignIssueImpl } from "./assignIssue.js";
export { setPriority, setPriorityImpl } from "./setPriority.js";
export { addLabel, addLabelImpl } from "./addLabel.js";
export { listTeams, listTeamsImpl } from "./listTeams.js";
export { createProject, createProjectImpl } from "./createProject.js";
