import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { Incident, SnoozeInput } from "./types.js";

/** Raw implementation of pagerduty.snooze (REST `POST /incidents/{id}/snooze`). */
export async function snoozeImpl(
  input: SnoozeInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<Incident> {
  return deps.pagerduty.snooze(input.incidentId, input.duration);
}

/** pagerduty.snooze — snooze an incident for a number of seconds via the REST API. */
export const snooze = task(
  { name: "pagerduty.snooze", retry: PD_RETRY },
  snoozeImpl,
);
