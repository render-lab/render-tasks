// @render-lab/triggers — the trigger layer for Render Workflows.
//
// Workflows have no built-in scheduler or HTTP entry point: a run is started by
// an SDK/API call. This package provides the two triggers you deploy alongside a
// workflow — a Hono dispatch server (on-demand HTTP + signed webhooks) and a cron
// helper — both thin clients over the Render SDK's workflow dispatch.

export { renderDispatcher, type WorkflowDispatcher, type RunOutcome } from "./dispatch.js";
export {
  createDispatchServer,
  serveDispatchServer,
  type DispatchServerOptions,
} from "./server.js";
export { runCron, type RunCronOptions, type CronResult } from "./cron.js";
export {
  githubAdapter,
  verifyGithubSignature,
  type GitHubAdapterOptions,
} from "./webhooks/github.js";
export type {
  WebhookAdapter,
  WebhookRequest,
  WebhookContext,
  WebhookDispatch,
} from "./webhooks/types.js";
