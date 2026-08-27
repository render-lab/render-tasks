import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { TrashInput, TrashResult } from "./types.js";

/** Raw implementation of gmail.trash. */
export async function trashImpl(
  ctx: TaskContext,
  input: TrashInput,
  deps: GmailDeps = defaultDeps,
): Promise<TrashResult> {
  const { id } = await deps.gmail.trash(input.messageId);
  return { messageId: id };
}

/** Move a message to the trash. */
export const trash = task(
  { name: "gmail.trash", retry: GMAIL_RETRY },
  trashImpl,
);
