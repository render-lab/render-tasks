// @render-lab/tasks-slack — durable Slack tasks.
//
// Importing this module registers slack.postMessage with the Workflows
// TaskRegistry as a side effect.

export * from "./types.js";
export {
  webhookPort,
  webApiPort,
  requireWeb,
  defaultDeps,
  type SlackPort,
  type SlackWebPort,
  type SlackReaction,
  type SlackReply,
  type SlackDeps,
  type FetchLike,
  type WebFetchLike,
} from "./client.js";
export { renderBlocks } from "./render.js";
export { SLACK_RETRY, AWAIT_RETRY } from "./retry.js";
export { postMessage, postMessageImpl } from "./postMessage.js";
export { openThread, openThreadImpl } from "./openThread.js";
export { updateMessage, updateMessageImpl } from "./updateMessage.js";
export { awaitReaction, awaitReactionImpl } from "./awaitReaction.js";
export { uploadFile, uploadFileImpl } from "./uploadFile.js";
export { awaitReply, awaitReplyImpl } from "./awaitReply.js";
export { addReaction, addReactionImpl } from "./addReaction.js";
export { scheduleMessage, scheduleMessageImpl } from "./scheduleMessage.js";
export {
  listChannelHistory,
  listChannelHistoryImpl,
} from "./listChannelHistory.js";
export { getPermalink, getPermalinkImpl } from "./getPermalink.js";
