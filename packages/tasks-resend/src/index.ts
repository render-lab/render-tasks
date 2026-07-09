// @render-lab/tasks-resend — durable Resend email tasks.
//
// Importing this module registers resend.send, resend.template, and
// resend.awaitReply with the Workflows TaskRegistry as a side effect.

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
