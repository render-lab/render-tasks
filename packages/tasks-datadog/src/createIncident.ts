import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DatadogDeps } from "./client.js";
import { DATADOG_NO_RETRY } from "./retry.js";
import type { CreateIncidentInput, IncidentDTO } from "./types.js";

/**
 * Raw implementation of datadog.createIncident. Datadog incident creation has
 * no stable request idempotency key, so this runs with zero retries: a retried
 * create would open a second incident rather than converge.
 */
export async function createIncidentImpl(
  ctx: TaskContext,
  input: CreateIncidentInput,
  deps: DatadogDeps = defaultDeps,
): Promise<IncidentDTO> {
  return deps.datadog.createIncident(input);
}

/** Open a new incident (non-idempotent, no retry). */
export const createIncident = task(
  { name: "datadog.createIncident", retry: DATADOG_NO_RETRY },
  createIncidentImpl,
);
