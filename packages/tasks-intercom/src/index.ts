// @render-lab/tasks-intercom — durable Intercom tasks.
//
// Importing this module registers intercom.getConversation, intercom.reply,
// intercom.tagUser, intercom.createTicket, intercom.searchConversations,
// intercom.assignConversation, intercom.closeConversation, intercom.getContact,
// intercom.updateContact, and intercom.addNote with the Workflows TaskRegistry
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
export {
  searchConversations,
  searchConversationsImpl,
} from "./searchConversations.js";
export {
  assignConversation,
  assignConversationImpl,
} from "./assignConversation.js";
export {
  closeConversation,
  closeConversationImpl,
} from "./closeConversation.js";
export { getContact, getContactImpl } from "./getContact.js";
export { updateContact, updateContactImpl } from "./updateContact.js";
export { addNote, addNoteImpl } from "./addNote.js";
