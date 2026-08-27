import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_RETRY } from "./retry.js";
import type { GetIncidentInput, IncidentDTO } from "./types.js";

/** Raw implementation of datadog.getIncident — read one incident by ID. */
export async function getIncidentImpl(
  ctx: TaskContext,
  input: GetIncidentInput,
  deps: DatadogDeps = defaultDeps,
): Promise<IncidentDTO> {
  return deps.datadog.getIncident(input.incidentId);
}

/** Fetch a single incident's current state. */
export const getIncident = task(
  { name: "datadog.getIncident", retry: DATADOG_RETRY },
  getIncidentImpl,
);
