import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { CalEvent, UpdateEventInput } from "./types.js";

/** Raw implementation of gcal.updateEvent. */
export async function updateEventImpl(
  ctx: TaskContext,
  input: UpdateEventInput,
  deps: GcalDeps = defaultDeps,
): Promise<CalEvent> {
  const { calendarId, eventId, ...changes } = input;
  return deps.gcal.updateEvent(calendarId, eventId, changes);
}

/** Partial update of an event (only the passed fields). */
export const updateEvent = task(
  { name: "gcal.updateEvent", retry: GCAL_RETRY },
  updateEventImpl,
);
