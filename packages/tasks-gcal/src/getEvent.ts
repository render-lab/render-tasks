import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { CalEvent, GetEventInput } from "./types.js";

/** Raw implementation of gcal.getEvent. */
export async function getEventImpl(
  ctx: TaskContext,
  input: GetEventInput,
  deps: GcalDeps = defaultDeps,
): Promise<CalEvent> {
  return deps.gcal.getEvent(input.calendarId, input.eventId);
}

/** Fetch a single event by id. */
export const getEvent = task(
  { name: "gcal.getEvent", retry: GCAL_RETRY },
  getEventImpl,
);
