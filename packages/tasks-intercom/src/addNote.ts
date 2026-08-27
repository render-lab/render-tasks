import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { AddNoteInput, AddNoteResult } from "./types.js";

/** Raw implementation of intercom.addNote. */
export async function addNoteImpl(
  ctx: TaskContext,
  input: AddNoteInput,
  deps: IntercomDeps = defaultDeps,
): Promise<AddNoteResult> {
  const { id } = await deps.intercom.addNote(
    input.conversationId,
    input.adminId,
    input.body,
  );
  return { conversationId: input.conversationId, partId: id };
}

/** Attach an internal admin note to a conversation. */
export const addNote = task(
  { name: "intercom.addNote", retry: INTERCOM_RETRY },
  addNoteImpl,
);
