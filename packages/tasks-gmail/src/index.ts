// @render-lab/tasks-gmail — durable Gmail tasks.
//
// Importing this module registers gmail.search, gmail.draft, gmail.label, and
// gmail.send with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  gmailFetchPort,
  toGmailMessage,
  buildRawMessage,
  defaultDeps,
  type GmailPort,
  type GmailDeps,
  type FetchLike,
} from "./client.js";
export { GMAIL_RETRY } from "./retry.js";
export { search, searchImpl } from "./search.js";
export { draft, draftImpl } from "./draft.js";
export { label, labelImpl } from "./label.js";
export { send, sendImpl } from "./send.js";
