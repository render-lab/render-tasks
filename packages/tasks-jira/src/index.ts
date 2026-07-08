// @render-lab/tasks-jira — durable Jira tasks.
//
// Importing this module registers jira.createIssue, jira.transition,
// jira.comment, and jira.jql with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  httpPort,
  textToAdf,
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
