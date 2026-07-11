// @render-lab/tasks-gitlab — durable GitLab tasks.
//
// Importing this module registers the gitlab.* tasks (listMergeRequests,
// mergeWhenGreen, createMergeRequest, getMergeRequest, createIssue, getIssue,
// closeIssue, comment, triggerPipeline, getPipelineStatus) with the Workflows
// TaskRegistry as a side effect.

export * from "./types.js";
export {
  gitlabFetchPort,
  toMergeRequest,
  toPipeline,
  toIssue,
  toChecksState,
  defaultDeps,
  type GitLabPort,
  type GitLabDeps,
  type FetchLike,
} from "./client.js";
export { GITLAB_RETRY } from "./retry.js";
export { listMergeRequests, listMergeRequestsImpl } from "./listMergeRequests.js";
export { mergeWhenGreen, mergeWhenGreenImpl } from "./mergeWhenGreen.js";
export { createIssue, createIssueImpl } from "./createIssue.js";
export { comment, commentImpl } from "./comment.js";
export { createMergeRequest, createMergeRequestImpl } from "./createMergeRequest.js";
export { getMergeRequest, getMergeRequestImpl } from "./getMergeRequest.js";
export { triggerPipeline, triggerPipelineImpl } from "./triggerPipeline.js";
export { getPipelineStatus, getPipelineStatusImpl } from "./getPipelineStatus.js";
export { getIssue, getIssueImpl } from "./getIssue.js";
export { closeIssue, closeIssueImpl } from "./closeIssue.js";
