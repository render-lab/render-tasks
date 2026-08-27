import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PagerDutyDeps } from "./client.js";
import { PD_RETRY } from "./retry.js";
import type { AddNoteInput, AddNoteResult } from "./types.js";

/** Raw implementation of pagerduty.addNote (REST `POST /incidents/{id}/notes`). */
export async function addNoteImpl(
  ctx: TaskContext,
  input: AddNoteInput,
  deps: PagerDutyDeps = defaultDeps,
): Promise<AddNoteResult> {
  const { noteId } = await deps.pagerduty.addNote(input.incidentId, input.note);
  return { incidentId: input.incidentId, noteId };
}

/** Append a note to an existing incident via the REST API. */
export const addNote = task(
  { name: "pagerduty.addNote", retry: PD_RETRY },
  addNoteImpl,
);
