// @render-lab/tasks-slack — durable Slack tasks.
//
// Importing this module registers slack.postMessage with the Workflows
// TaskRegistry as a side effect.

export * from "./types.js";
export {
  webhookPort,
  defaultDeps,
  type SlackPort,
  type SlackDeps,
  type FetchLike,
} from "./client.js";
export { renderBlocks } from "./render.js";
export { SLACK_RETRY } from "./retry.js";
export { postMessage, postMessageImpl } from "./postMessage.js";
