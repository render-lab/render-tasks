import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { DraftInput, DraftResult } from "./types.js";

/** Raw implementation of gmail.draft. */
export async function draftImpl(
  ctx: TaskContext,
  input: DraftInput,
  deps: GmailDeps = defaultDeps,
): Promise<DraftResult> {
  const { id } = await deps.gmail.createDraft(
    input.to,
    input.subject,
    input.body,
  );
  return { draftId: id };
}

/** Create a draft message (base64url RFC822). */
export const draft = task(
  { name: "gmail.draft", retry: GMAIL_RETRY },
  draftImpl,
);
