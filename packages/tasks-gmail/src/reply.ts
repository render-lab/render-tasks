import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_NO_RETRY } from "./retry.js";
import type { ReplyInput, ThreadReplyResult } from "./types.js";

/** Raw implementation of gmail.reply. */
export async function replyImpl(
  ctx: TaskContext,
  input: ReplyInput,
  deps: GmailDeps = defaultDeps,
): Promise<ThreadReplyResult> {
  const { id, threadId } = await deps.gmail.reply(input.messageId, input.body);
  return { messageId: id, threadId };
}

/** Reply in-thread with In-Reply-To/References set. */
export const reply = task(
  { name: "gmail.reply", retry: GMAIL_NO_RETRY },
  replyImpl,
);
