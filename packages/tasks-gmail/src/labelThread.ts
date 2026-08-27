import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { LabelThreadInput, LabelThreadResult } from "./types.js";

/**
 * Raw implementation of gmail.labelThread.
 *
 * `gmail.label` is message-scoped, so marking a conversation meant labelling
 * each message and racing anything that arrived in between. Gmail's thread
 * modify endpoint applies to every message at once, which is what makes a
 * "handled" marker reliable enough to gate reruns on.
 *
 * Takes label ids, not names - resolve them with gmail.listLabels.
 */
export async function labelThreadImpl(
  ctx: TaskContext,
  input: LabelThreadInput,
  deps: GmailDeps = defaultDeps,
): Promise<LabelThreadResult> {
  await deps.gmail.modifyThreadLabels(
    input.threadId,
    input.addLabels ?? [],
    input.removeLabels ?? [],
  );
  return { threadId: input.threadId };
}

/** Add/remove label ids across every message in a thread. */
export const labelThread = task(
  { name: "gmail.labelThread", retry: GMAIL_RETRY },
  labelThreadImpl,
);
