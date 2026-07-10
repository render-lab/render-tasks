// @render-lab/tasks-jira — durable Jira tasks.
//
// Importing this module registers jira.createIssue, jira.transition,
// jira.comment, jira.jql, jira.getIssue, jira.updateIssue, jira.assignIssue,
// jira.listTransitions, jira.linkIssues, and jira.addAttachment with the
// Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  httpPort,
  textToAdf,
  toIssueDTO,
  defaultDeps,
  type JiraPort,
  type JiraDeps,
  type JiraFields,
  type FetchLike,
} from "./client.js";
export { JIRA_RETRY } from "./retry.js";
export { createIssue, createIssueImpl } from "./createIssue.js";
export { transition, transitionImpl } from "./transition.js";
export { comment, commentImpl } from "./comment.js";
export { jql, jqlImpl } from "./jql.js";
export { getIssue, getIssueImpl } from "./getIssue.js";
export { updateIssue, updateIssueImpl } from "./updateIssue.js";
export { assignIssue, assignIssueImpl } from "./assignIssue.js";
export { listTransitions, listTransitionsImpl } from "./listTransitions.js";
export { linkIssues, linkIssuesImpl } from "./linkIssues.js";
export { addAttachment, addAttachmentImpl } from "./addAttachment.js";
