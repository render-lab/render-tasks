import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { CalEvent, CreateEventInput } from "./types.js";

/** Raw implementation of gcal.createEvent. */
export async function createEventImpl(
  ctx: TaskContext,
  input: CreateEventInput,
  deps: GcalDeps = defaultDeps,
): Promise<CalEvent> {
  const { calendarId, ...ev } = input;
  return deps.gcal.createEvent(calendarId, ev);
}

/** Create a calendar event. */
export const createEvent = task(
  { name: "gcal.createEvent", retry: GCAL_RETRY },
  createEventImpl,
);
