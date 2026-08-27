import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { Incident, ListIncidentsInput } from "./types.js";

/** Raw implementation of pagerduty.listIncidents (REST `GET /incidents`). */
export async function listIncidentsImpl(
  ctx: TaskContext,
  input: ListIncidentsInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<Incident[]> {
  return deps.pagerduty.listIncidents({
    statuses: input.statuses,
    urgency: input.urgency,
    limit: input.limit,
  });
}

/** List incidents, optionally filtered by status/urgency. */
export const listIncidents = task(
  { name: "pagerduty.listIncidents", retry: PD_RETRY },
  listIncidentsImpl,
);
