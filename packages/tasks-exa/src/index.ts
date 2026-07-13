// @render-lab/tasks-exa — durable Exa tasks.
//
// Importing this module registers the exa.* tasks (search, getContents, answer,
// startAgent, awaitAgent, cancelAgent, createWebset, awaitWebset, cancelWebset,
// listWebsetItems, createWebsetMonitor, deleteWebset) with the Workflows
// TaskRegistry as a side effect. The `./webhooks` subpath is registration-free
// and is NOT re-exported here (ADR-0017).

export * from "./types.js";
export {
  exaSdkPort,
  defaultDeps,
  type ExaPort,
  type ExaDeps,
  type ExaSdkFactory,
  type ExaSdkPortOptions,
} from "./client.js";
export {
  EXA_READ_RETRY,
  EXA_IDEMPOTENT_WRITE_RETRY,
  EXA_CREATE_RETRY,
  EXA_CANCEL_RETRY,
  EXA_AWAIT_RETRY,
} from "./retry.js";
export { search, searchImpl } from "./search.js";
export { getContents, getContentsImpl } from "./getContents.js";
export { answer, answerImpl } from "./answer.js";
export { startAgent, startAgentImpl } from "./startAgent.js";
export { awaitAgent, awaitAgentImpl } from "./awaitAgent.js";
export { cancelAgent, cancelAgentImpl } from "./cancelAgent.js";
export { createWebset, createWebsetImpl } from "./createWebset.js";
export { awaitWebset, awaitWebsetImpl } from "./awaitWebset.js";
export { cancelWebset, cancelWebsetImpl } from "./cancelWebset.js";
export { listWebsetItems, listWebsetItemsImpl } from "./listWebsetItems.js";
export { createWebsetMonitor, createWebsetMonitorImpl } from "./createWebsetMonitor.js";
export { deleteWebset, deleteWebsetImpl } from "./deleteWebset.js";
