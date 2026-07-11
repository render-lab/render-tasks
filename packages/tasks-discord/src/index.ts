// @render-lab/tasks-discord — durable Discord tasks.
//
// Importing this module registers discord.postMessage, discord.editMessage,
// discord.addReaction, discord.awaitReaction, discord.createWebhookMessage,
// discord.listMessages, discord.createThread, and discord.awaitButton with the
// Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  botPort,
  requireInteractions,
  defaultDeps,
  type DiscordPort,
  type InteractionPort,
  type DiscordDeps,
  type FetchLike,
} from "./client.js";
export {
  DISCORD_RETRY,
  AWAIT_BUTTON_RETRY,
  AWAIT_REACTION_RETRY,
} from "./retry.js";
export { postMessage, postMessageImpl } from "./postMessage.js";
export { createThread, createThreadImpl } from "./createThread.js";
export { awaitButton, awaitButtonImpl } from "./awaitButton.js";
export { editMessage, editMessageImpl } from "./editMessage.js";
export { addReaction, addReactionImpl } from "./addReaction.js";
export { awaitReaction, awaitReactionImpl } from "./awaitReaction.js";
export {
  createWebhookMessage,
  createWebhookMessageImpl,
} from "./createWebhookMessage.js";
export { listMessages, listMessagesImpl } from "./listMessages.js";
