// @render-lab/tasks-sentry — durable Sentry tasks.
//
// Importing this module registers sentry.listNewErrors, sentry.getIssue,
// sentry.resolveIssue, sentry.assignIssue, sentry.getLatestEvent,
// sentry.ignoreIssue, sentry.addComment, sentry.listEvents, and
// sentry.listProjects with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  sentryFetchPort,
  toSentryIssue,
  toSentryEvent,
  toSentryProject,
  defaultDeps,
  type SentryPort,
  type SentryDeps,
  type FetchLike,
} from "./client.js";
export { SENTRY_RETRY } from "./retry.js";
export { listNewErrors, listNewErrorsImpl } from "./listNewErrors.js";
export { getIssue, getIssueImpl } from "./getIssue.js";
export { resolveIssue, resolveIssueImpl } from "./resolveIssue.js";
export { assignIssue, assignIssueImpl } from "./assignIssue.js";
export { getLatestEvent, getLatestEventImpl } from "./getLatestEvent.js";
export { ignoreIssue, ignoreIssueImpl } from "./ignoreIssue.js";
export { addComment, addCommentImpl } from "./addComment.js";
export { listEvents, listEventsImpl } from "./listEvents.js";
export { listProjects, listProjectsImpl } from "./listProjects.js";
