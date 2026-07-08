// @render-lab/tasks-email — durable email tasks.
//
// Importing this module registers email.send, email.template, and
// email.awaitReply with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  resendPort,
  requireInbox,
  defaultDeps,
  type EmailPort,
  type InboxPort,
  type EmailDeps,
  type FetchLike,
} from "./client.js";
export { renderTemplate } from "./render.js";
export { EMAIL_RETRY, AWAIT_REPLY_RETRY } from "./retry.js";
export { send, sendImpl } from "./send.js";
export { template, templateImpl } from "./template.js";
export { awaitReply, awaitReplyImpl } from "./awaitReply.js";
