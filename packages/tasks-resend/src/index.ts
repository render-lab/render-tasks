// @render-lab/tasks-resend — durable Resend email tasks.
//
// Importing this module registers resend.send, resend.sendBatch,
// resend.template, resend.awaitReply, resend.createBroadcast,
// resend.sendBroadcast, resend.addContact, resend.listAudiences,
// resend.getDeliveryStatus, and resend.verifyWebhook with the Workflows
// TaskRegistry as a side effect.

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
export { sendBatch, sendBatchImpl } from "./sendBatch.js";
export { template, templateImpl } from "./template.js";
export { awaitReply, awaitReplyImpl } from "./awaitReply.js";
export { createBroadcast, createBroadcastImpl } from "./createBroadcast.js";
export { sendBroadcast, sendBroadcastImpl } from "./sendBroadcast.js";
export { addContact, addContactImpl } from "./addContact.js";
export { listAudiences, listAudiencesImpl } from "./listAudiences.js";
export {
  getDeliveryStatus,
  getDeliveryStatusImpl,
} from "./getDeliveryStatus.js";
export { verifyWebhook, verifyWebhookImpl } from "./verifyWebhook.js";
