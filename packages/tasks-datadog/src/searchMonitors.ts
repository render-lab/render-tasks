import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_RETRY } from "./retry.js";
import type { MonitorDTO, SearchMonitorsInput } from "./types.js";

/**
 * Raw implementation of datadog.searchMonitors — a read-only, typed delegation
 * to the port. `perPage`, when present, must be an integer from 1 through 100
 * to keep the result under the Render Workflows payload limit; the port
 * follows one requested page only.
 */
export async function searchMonitorsImpl(
  ctx: TaskContext,
  input: SearchMonitorsInput,
  deps: DatadogDeps = defaultDeps,
): Promise<MonitorDTO[]> {
  if (input.perPage !== undefined) {
    if (!Number.isInteger(input.perPage) || input.perPage < 1 || input.perPage > 100) {
      throw new Error("searchMonitors perPage must be an integer from 1 through 100.");
    }
  }
  return deps.datadog.searchMonitors(input);
}

/** Search monitors by query, one page at a time. */
export const searchMonitors = task(
  { name: "datadog.searchMonitors", retry: DATADOG_RETRY },
  searchMonitorsImpl,
);
