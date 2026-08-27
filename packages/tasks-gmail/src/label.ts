import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { LabelInput, LabelResult } from "./types.js";

/** Raw implementation of gmail.label. */
export async function labelImpl(
  ctx: TaskContext,
  input: LabelInput,
  deps: GmailDeps = defaultDeps,
): Promise<LabelResult> {
  await deps.gmail.modifyLabels(
    input.messageId,
    input.addLabels ?? [],
    input.removeLabels ?? [],
  );
  return { messageId: input.messageId };
}

/** Add/remove label ids on a message. */
export const label = task(
  { name: "gmail.label", retry: GMAIL_RETRY },
  labelImpl,
);
