import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, firstFreeSlot, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { SuggestTimeInput, SuggestTimeResult } from "./types.js";

/**
 * Raw implementation of gcal.suggestTime. Lists events in the next `withinDays`
 * and returns the first free `durationMinutes` slot via the pure `firstFreeSlot`
 * helper. Throws (so the durable retry can surface it) when no slot fits.
 */
export async function suggestTimeImpl(
  ctx: TaskContext,
  input: SuggestTimeInput,
  deps: GcalDeps = defaultDeps,
): Promise<SuggestTimeResult> {
  const from = new Date();
  const until = new Date(
    from.getTime() + (input.withinDays ?? 7) * 24 * 60 * 60 * 1000,
  );
  const events = await deps.gcal.listEvents(
    input.calendarId,
    from.toISOString(),
    until.toISOString(),
    250,
  );
  const busy = events.map((e) => ({ start: e.start, end: e.end }));
  const slot = firstFreeSlot(
    busy,
    input.durationMinutes,
    from.toISOString(),
    until.toISOString(),
  );
  if (!slot) {
    throw new Error(
      `No free ${input.durationMinutes}-minute slot found within ${input.withinDays ?? 7} days.`,
    );
  }
  return slot;
}

/** Find the first free slot of a given length. */
export const suggestTime = task(
  { name: "gcal.suggestTime", retry: GCAL_RETRY },
  suggestTimeImpl,
);
