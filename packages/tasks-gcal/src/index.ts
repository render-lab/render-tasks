// @render-lab/tasks-gcal — durable Google Calendar tasks.
//
// Importing this module registers gcal.createEvent, gcal.suggestTime,
// gcal.respond, and gcal.listEvents with the Workflows TaskRegistry as a side
// effect.

export * from "./types.js";
export {
  gcalFetchPort,
  firstFreeSlot,
  defaultDeps,
  type GcalPort,
  type GcalDeps,
  type FetchLike,
} from "./client.js";
export { GCAL_RETRY } from "./retry.js";
export { createEvent, createEventImpl } from "./createEvent.js";
export { suggestTime, suggestTimeImpl } from "./suggestTime.js";
export { respond, respondImpl } from "./respond.js";
export { listEvents, listEventsImpl } from "./listEvents.js";
