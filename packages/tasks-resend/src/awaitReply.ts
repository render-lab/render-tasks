import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, requireInbox, type EmailDeps } from "./client.js";
import { AWAIT_REPLY_RETRY } from "./retry.js";
import type { AwaitReplyInput, AwaitReplyResult } from "./types.js";

/**
 * Raw implementation of resend.awaitReply — a durable human wait.
 *
 * SDK 0.6.0 has no native sleep/await, so this is a poll-with-retry: it throws
 * when no matching reply is present yet, and the durable `AWAIT_REPLY_RETRY`
 * policy re-runs it until a human replies (or the retries are exhausted).
 *
 * There is no default inbox provider (POC limitation); inject `deps.inbox`.
 */
export async function awaitReplyImpl(
  ctx: TaskContext,
  input: AwaitReplyInput,
  deps: EmailDeps = defaultDeps,
): Promise<AwaitReplyResult> {
  const inbox = requireInbox(deps);
  const reply = await pollUntil(
    () =>
      inbox.findReply({
        toAddress: input.toAddress,
        correlationId: input.correlationId,
        sinceISO: input.sinceISO,
      }),
    `awaitReply: no reply yet for ${input.correlationId} to ${input.toAddress}`,
  );
  return {
    replied: true,
    from: reply.from,
    text: reply.text,
    receivedAt: reply.receivedAt,
  };
}

/** Block until a matching reply arrives. */
export const awaitReply = task(
  { name: "resend.awaitReply", retry: AWAIT_REPLY_RETRY },
  awaitReplyImpl,
);
