import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { AssignIncidentInput, Incident } from "./types.js";

/** Raw implementation of pagerduty.assignIncident (REST `PUT /incidents/{id}`). */
export async function assignIncidentImpl(
  ctx: TaskContext,
  input: AssignIncidentInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<Incident> {
  return deps.pagerduty.assignIncident(input.incidentId, input.assigneeId);
}

/** (re)assign an incident to a user via the REST API. */
export const assignIncident = task(
  { name: "pagerduty.assignIncident", retry: PD_RETRY },
  assignIncidentImpl,
);
