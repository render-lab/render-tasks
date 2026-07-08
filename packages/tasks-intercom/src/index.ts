// @render-lab/tasks-intercom — durable Intercom tasks.
//
// Importing this module registers intercom.getConversation, intercom.reply,
// intercom.tagUser, and intercom.createTicket with the Workflows TaskRegistry
// as a side effect.

export * from "./types.js";
export {
  fetchPort,
  defaultDeps,
  type IntercomPort,
  type IntercomDeps,
  type FetchLike,
} from "./client.js";
export { INTERCOM_RETRY } from "./retry.js";
export { getConversation, getConversationImpl } from "./getConversation.js";
export { reply, replyImpl } from "./reply.js";
export { tagUser, tagUserImpl } from "./tagUser.js";
export { createTicket, createTicketImpl } from "./createTicket.js";
