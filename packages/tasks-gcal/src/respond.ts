import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GcalDeps } from "./client.js";
import { GCAL_RETRY } from "./retry.js";
import type { RespondInput, RespondResult } from "./types.js";

/** Raw implementation of gcal.respond. */
export async function respondImpl(
  ctx: TaskContext,
  input: RespondInput,
  deps: GcalDeps = defaultDeps,
): Promise<RespondResult> {
  await deps.gcal.respond(input.calendarId, input.eventId, input.response);
  return { eventId: input.eventId, response: input.response };
}

/** Set the current user's RSVP (accepted/declined/tentative). */
export const respond = task(
  { name: "gcal.respond", retry: GCAL_RETRY },
  respondImpl,
);
