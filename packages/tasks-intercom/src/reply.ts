import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type IntercomDeps } from "./client.js";
import { INTERCOM_RETRY } from "./retry.js";
import type { ReplyInput, ReplyResult } from "./types.js";

/** Raw implementation of intercom.reply. */
export async function replyImpl(
  ctx: TaskContext,
  input: ReplyInput,
  deps: IntercomDeps = defaultDeps,
): Promise<ReplyResult> {
  const type = input.type ?? "comment";
  const { id } = await deps.intercom.reply(
    input.conversationId,
    input.body,
    type,
  );
  return { conversationId: input.conversationId, partId: id };
}

/** Post a public reply (default) or an internal note. */
export const reply = task(
  { name: "intercom.reply", retry: INTERCOM_RETRY },
  replyImpl,
);
