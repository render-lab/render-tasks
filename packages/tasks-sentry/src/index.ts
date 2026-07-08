// @render-lab/tasks-sentry — durable Sentry tasks.
//
// Importing this module registers sentry.listNewErrors, sentry.getIssue,
// sentry.resolveIssue, and sentry.assignIssue with the Workflows TaskRegistry
// as a side effect.

export * from "./types.js";
export {
  sentryFetchPort,
  toSentryIssue,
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
