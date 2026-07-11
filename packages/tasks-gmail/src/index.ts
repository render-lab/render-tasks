// @render-lab/tasks-gmail — durable Gmail tasks.
//
// Importing this module registers the gmail.* tasks (search, getMessage,
// getThread, draft, send, reply, forward, label, createLabel, archive, trash,
// awaitReply) with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  gmailFetchPort,
  toGmailMessage,
  toGmailFullMessage,
  decodeBody,
  buildRawMessage,
  defaultDeps,
  type GmailPort,
  type GmailDeps,
  type FetchLike,
} from "./client.js";
export { GMAIL_RETRY, AWAIT_REPLY_RETRY } from "./retry.js";
export { search, searchImpl } from "./search.js";
export { draft, draftImpl } from "./draft.js";
export { label, labelImpl } from "./label.js";
export { send, sendImpl } from "./send.js";
export { getMessage, getMessageImpl } from "./getMessage.js";
export { getThread, getThreadImpl } from "./getThread.js";
export { reply, replyImpl } from "./reply.js";
export { forward, forwardImpl } from "./forward.js";
export { createLabel, createLabelImpl } from "./createLabel.js";
export { archive, archiveImpl } from "./archive.js";
export { trash, trashImpl } from "./trash.js";
export { awaitReply, awaitReplyImpl } from "./awaitReply.js";
