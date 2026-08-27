// @render-lab/tasks-gmail — durable Gmail tasks.
//
// Importing this module registers the gmail.* tasks (search, getMessage,
// getThread, getFullThread, draft, draftReply, send, reply, forward, label,
// labelThread, createLabel, listLabels, archive, trash, awaitReply) with the
// Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  gmailFetchPort,
  toGmailMessage,
  toGmailFullMessage,
  decodeBody,
  buildRawMessage,
  replyHeaders,
  defaultDeps,
  type GmailPort,
  type GmailDeps,
  type FetchLike,
} from "./client.js";
export { GMAIL_RETRY, AWAIT_REPLY_RETRY } from "./retry.js";
export { search, searchImpl } from "./search.js";
export { draft, draftImpl } from "./draft.js";
export { draftReply, draftReplyImpl } from "./draftReply.js";
export { label, labelImpl } from "./label.js";
export { labelThread, labelThreadImpl } from "./labelThread.js";
export { send, sendImpl } from "./send.js";
export { getMessage, getMessageImpl } from "./getMessage.js";
export { getThread, getThreadImpl } from "./getThread.js";
export { getFullThread, getFullThreadImpl } from "./getFullThread.js";
export { reply, replyImpl } from "./reply.js";
export { forward, forwardImpl } from "./forward.js";
export { createLabel, createLabelImpl } from "./createLabel.js";
export { listLabels, listLabelsImpl } from "./listLabels.js";
export { archive, archiveImpl } from "./archive.js";
export { trash, trashImpl } from "./trash.js";
export { awaitReply, awaitReplyImpl } from "./awaitReply.js";
