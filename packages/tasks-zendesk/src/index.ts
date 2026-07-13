// @render-lab/tasks-zendesk — durable Zendesk Support tasks.
//
// Importing this module registers the zendesk.* tasks (getTicket, searchTickets,
// createTicket, updateTicket, replyToTicket, listTicketComments, startBulkUpdate,
// getJobStatus, awaitJob, incrementalExportTickets, verifyWebhook) with the
// Workflows TaskRegistry as a side effect. The `./webhooks` subpath is
// registration-free and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  zendeskFetchPort,
  defaultDeps,
  ZendeskUpdateConflictError,
  type ZendeskPort,
  type ZendeskDeps,
  type ZendeskHttpPortOptions,
  type FetchLike,
} from "./client.js";
export {
  ZENDESK_READ_RETRY,
  ZENDESK_SAFE_WRITE_RETRY,
  ZENDESK_NO_RETRY,
  ZENDESK_AWAIT_RETRY,
} from "./retry.js";
export { verifyZendeskSignature } from "./webhook-verification.js";
export { getTicket, getTicketImpl } from "./getTicket.js";
export { searchTickets, searchTicketsImpl } from "./searchTickets.js";
export { createTicket, createTicketImpl } from "./createTicket.js";
export { updateTicket, updateTicketImpl } from "./updateTicket.js";
export { replyToTicket, replyToTicketImpl } from "./replyToTicket.js";
export { listTicketComments, listTicketCommentsImpl } from "./listTicketComments.js";
export { startBulkUpdate, startBulkUpdateImpl } from "./startBulkUpdate.js";
export { getJobStatus, getJobStatusImpl } from "./getJobStatus.js";
export { awaitJob, awaitJobImpl } from "./awaitJob.js";
export {
  incrementalExportTickets,
  incrementalExportTicketsImpl,
} from "./incrementalExportTickets.js";
export { verifyWebhook, verifyWebhookImpl } from "./verifyWebhook.js";
