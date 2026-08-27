import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { GetIncidentInput, Incident } from "./types.js";

/** Raw implementation of pagerduty.getIncident (REST `GET /incidents/{id}`). */
export async function getIncidentImpl(
  ctx: TaskContext,
  input: GetIncidentInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<Incident> {
  return deps.pagerduty.getIncident(input.incidentId);
}

/** Fetch a single incident by its REST id. */
export const getIncident = task(
  { name: "pagerduty.getIncident", retry: PD_RETRY },
  getIncidentImpl,
);
