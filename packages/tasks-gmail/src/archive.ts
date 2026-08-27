import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { ArchiveInput, ArchiveResult } from "./types.js";

/** Raw implementation of gmail.archive. */
export async function archiveImpl(
  ctx: TaskContext,
  input: ArchiveInput,
  deps: GmailDeps = defaultDeps,
): Promise<ArchiveResult> {
  const { id } = await deps.gmail.archive(input.messageId);
  return { messageId: id };
}

/** Remove the INBOX label (archive) from a message. */
export const archive = task(
  { name: "gmail.archive", retry: GMAIL_RETRY },
  archiveImpl,
);
