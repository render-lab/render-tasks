// @render-lab/tasks-datadog — durable Datadog tasks.
//
// Importing this module registers the datadog.* tasks (searchMonitors,
// getMonitor, awaitMonitorRecovery, createIncident, getIncident,
// updateIncident, createIncidentTodo, updateIncidentTodo, scheduleDowntime,
// cancelDowntime, postEvent, searchEvents) with the Workflows TaskRegistry as a
// side effect. The `./webhooks` subpath is registration-free and is NOT
// re-exported here (ADR-0017).

export * from "./types.js";
export {
  datadogFetchPort,
  defaultDeps,
  type DatadogPort,
  type DatadogDeps,
  type DatadogHttpPortOptions,
  type FetchLike,
} from "./client.js";
export {
  DATADOG_RETRY,
  DATADOG_NO_RETRY,
  DATADOG_AWAIT_RETRY,
} from "./retry.js";
export { searchMonitors, searchMonitorsImpl } from "./searchMonitors.js";
export { getMonitor, getMonitorImpl } from "./getMonitor.js";
export {
  awaitMonitorRecovery,
  awaitMonitorRecoveryImpl,
} from "./awaitMonitorRecovery.js";
export { createIncident, createIncidentImpl } from "./createIncident.js";
export { getIncident, getIncidentImpl } from "./getIncident.js";
export { updateIncident, updateIncidentImpl } from "./updateIncident.js";
export {
  createIncidentTodo,
  createIncidentTodoImpl,
} from "./createIncidentTodo.js";
export {
  updateIncidentTodo,
  updateIncidentTodoImpl,
} from "./updateIncidentTodo.js";
export { scheduleDowntime, scheduleDowntimeImpl } from "./scheduleDowntime.js";
export { cancelDowntime, cancelDowntimeImpl } from "./cancelDowntime.js";
export { postEvent, postEventImpl } from "./postEvent.js";
export { searchEvents, searchEventsImpl } from "./searchEvents.js";
