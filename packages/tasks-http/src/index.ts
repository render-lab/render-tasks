// @render-lab/tasks-http — durable HTTP tasks (fetch-only, no vendor SDK).
//
// Importing this module registers http.request, http.poll, and
// http.webhookVerify with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  buildUrl,
  getJsonPath,
  headersToRecord,
  defaultDeps,
  type HttpPort,
  type HttpDeps,
  type FetchLike,
  type FetchResponse,
  type FetchHeaders,
} from "./client.js";
export { HTTP_RETRY, POLL_RETRY } from "./retry.js";
export { request, requestImpl } from "./request.js";
export { poll, pollImpl, matches } from "./poll.js";
export { webhookVerify, webhookVerifyImpl } from "./webhookVerify.js";
