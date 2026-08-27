import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { FindFreeBusyInput, FreeBusyCalendar } from "./types.js";

/** Raw implementation of gcal.findFreeBusy. */
export async function findFreeBusyImpl(
  ctx: TaskContext,
  input: FindFreeBusyInput,
  deps: GcalDeps = defaultDeps,
): Promise<FreeBusyCalendar[]> {
  return deps.gcal.findFreeBusy(input.timeMin, input.timeMax, input.calendarIds);
}

/** Busy intervals per calendar over a window. */
export const findFreeBusy = task(
  { name: "gcal.findFreeBusy", retry: GCAL_RETRY },
  findFreeBusyImpl,
);
