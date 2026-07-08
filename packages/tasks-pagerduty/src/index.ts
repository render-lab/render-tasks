// @render-lab/tasks-pagerduty — durable PagerDuty tasks.
//
// Importing this module registers pagerduty.trigger, pagerduty.acknowledge,
// pagerduty.resolve, and pagerduty.addNote with the Workflows TaskRegistry as a
// side effect.

export * from "./types.js";
export {
  pagerDutyHttpPort,
  defaultDeps,
  type PagerDutyPort,
  type PagerDutyDeps,
  type EnqueuePayload,
  type EventAction,
  type FetchLike,
} from "./client.js";
export { PD_RETRY } from "./retry.js";
export { trigger, triggerImpl } from "./trigger.js";
export { acknowledge, acknowledgeImpl } from "./acknowledge.js";
export { resolve, resolveImpl } from "./resolve.js";
export { addNote, addNoteImpl } from "./addNote.js";
