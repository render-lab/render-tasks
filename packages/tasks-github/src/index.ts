// @render-lab/tasks-github — durable GitHub tasks.
//
// Importing this module registers github.listNewIssues and github.applyLabels
// with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  parseRepo,
  isPullRequest,
  toIssueDTO,
  octokitPort,
  defaultDeps,
  type GitHubPort,
  type GitHubDeps,
} from "./client.js";
export { GITHUB_RETRY } from "./retry.js";
export { listNewIssues, listNewIssuesImpl } from "./listNewIssues.js";
export { applyLabels, applyLabelsImpl } from "./applyLabels.js";
