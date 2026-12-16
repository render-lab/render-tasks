import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_NO_RETRY } from "./retry.js";
import type { ForwardInput, ThreadReplyResult } from "./types.js";

/** Raw implementation of gmail.forward. */
export async function forwardImpl(
  ctx: TaskContext,
  input: ForwardInput,
  deps: GmailDeps = defaultDeps,
): Promise<ThreadReplyResult> {
  const { id, threadId } = await deps.gmail.forward(
    input.messageId,
    input.to,
    input.note,
  );
  return { messageId: id, threadId };
}

/** Forward a message to new recipients with the original quoted. */
export const forward = task(
  { name: "gmail.forward", retry: GMAIL_NO_RETRY },
  forwardImpl,
);
