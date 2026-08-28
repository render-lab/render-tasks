import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type GmailDeps } from "./client.js";
import { GMAIL_RETRY } from "./retry.js";
import type { DraftReplyInput, DraftReplyResult } from "./types.js";

/**
 * Raw implementation of gmail.draftReply.
 *
 * `gmail.draft` creates a standalone draft; this one lands inside an existing
 * thread, which is what a review-before-send workflow needs. Gmail threads a
 * draft only when the threadId is on the message, References/In-Reply-To are RFC
 * 2822 compliant, and the Subject matches - the port builds all three from the
 * message being answered.
 *
 * Pass `from` when the mail arrived at an alias. Without it the draft goes out
 * under the mailbox's default address, which is the wrong sender for anything
 * addressed to a shared intake alias.
 */
export async function draftReplyImpl(
  ctx: TaskContext,
  input: DraftReplyInput,
  deps: GmailDeps = defaultDeps,
): Promise<DraftReplyResult> {
  const { id, threadId, messageId } = await deps.gmail.createDraftInThread(
    input.threadId,
    input.body,
    input.messageId,
    input.from,
  );
  return { draftId: id, threadId, messageId };
}

/** Draft a reply inside an existing thread. Never sends. */
export const draftReply = task(
  { name: "gmail.draftReply", retry: GMAIL_RETRY },
  draftReplyImpl,
);
