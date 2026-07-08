import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { CalEvent, ListEventsInput } from "./types.js";

/** Raw implementation of gcal.listEvents. */
export async function listEventsImpl(
  input: ListEventsInput,
  deps: GcalDeps = defaultDeps,
): Promise<CalEvent[]> {
  return deps.gcal.listEvents(
    input.calendarId,
    input.timeMin,
    input.timeMax,
    input.limit,
  );
}

/** gcal.listEvents — list events in a window (single, time-ordered). */
export const listEvents = task(
  { name: "gcal.listEvents", retry: GCAL_RETRY },
  listEventsImpl,
);
