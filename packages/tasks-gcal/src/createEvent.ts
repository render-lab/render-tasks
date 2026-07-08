import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { CalEvent, CreateEventInput } from "./types.js";

/** Raw implementation of gcal.createEvent. */
export async function createEventImpl(
  input: CreateEventInput,
  deps: GcalDeps = defaultDeps,
): Promise<CalEvent> {
  const { calendarId, ...ev } = input;
  return deps.gcal.createEvent(calendarId, ev);
}

/** gcal.createEvent — create a calendar event. */
export const createEvent = task(
  { name: "gcal.createEvent", retry: GCAL_RETRY },
  createEventImpl,
);
