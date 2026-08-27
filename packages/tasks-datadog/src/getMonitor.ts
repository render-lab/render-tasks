import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_RETRY } from "./retry.js";
import type { GetMonitorInput, MonitorDTO } from "./types.js";

/** Raw implementation of datadog.getMonitor — read one monitor by ID. */
export async function getMonitorImpl(
  ctx: TaskContext,
  input: GetMonitorInput,
  deps: DatadogDeps = defaultDeps,
): Promise<MonitorDTO> {
  return deps.datadog.getMonitor(input.monitorId);
}

/** Fetch a single monitor's current state. */
export const getMonitor = task(
  { name: "datadog.getMonitor", retry: DATADOG_RETRY },
  getMonitorImpl,
);
