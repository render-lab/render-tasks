import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { DeleteEventInput, DeleteEventResult } from "./types.js";

/** Raw implementation of gcal.deleteEvent. */
export async function deleteEventImpl(
  ctx: TaskContext,
  input: DeleteEventInput,
  deps: GcalDeps = defaultDeps,
): Promise<DeleteEventResult> {
  await deps.gcal.deleteEvent(input.calendarId, input.eventId);
  return { eventId: input.eventId, deleted: true };
}

/** Remove an event by id. */
export const deleteEvent = task(
  { name: "gcal.deleteEvent", retry: GCAL_RETRY },
  deleteEventImpl,
);
