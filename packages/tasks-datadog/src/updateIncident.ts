import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_RETRY } from "./retry.js";
import type { IncidentDTO, UpdateIncidentInput } from "./types.js";

/**
 * Raw implementation of datadog.updateIncident. The patch is absolute
 * (convergent), so a retry re-applies the same target state rather than
 * duplicating work — hence the general retry. An update with no mutable field
 * is rejected before the port is called.
 */
export async function updateIncidentImpl(
  ctx: TaskContext,
  input: UpdateIncidentInput,
  deps: DatadogDeps = defaultDeps,
): Promise<IncidentDTO> {
  if (
    input.title === undefined &&
    input.customerImpactScope === undefined &&
    input.severity === undefined &&
    input.status === undefined
  ) {
    throw new Error("updateIncident requires at least one mutable field.");
  }
  return deps.datadog.updateIncident(input);
}

/** Apply an absolute, convergent incident patch. */
export const updateIncident = task(
  { name: "datadog.updateIncident", retry: DATADOG_RETRY },
  updateIncidentImpl,
);
