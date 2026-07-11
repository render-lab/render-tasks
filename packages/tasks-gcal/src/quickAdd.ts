import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { CalEvent, QuickAddInput } from "./types.js";

/** Raw implementation of gcal.quickAdd. */
export async function quickAddImpl(
  input: QuickAddInput,
  deps: GcalDeps = defaultDeps,
): Promise<CalEvent> {
  return deps.gcal.quickAdd(input.calendarId, input.text);
}

/** gcal.quickAdd — create an event from a natural-language phrase. */
export const quickAdd = task(
  { name: "gcal.quickAdd", retry: GCAL_RETRY },
  quickAddImpl,
);
