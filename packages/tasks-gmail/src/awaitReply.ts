import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, type GmailDeps } from "./client.js";
import { AWAIT_REPLY_RETRY } from "./retry.js";
import type { AwaitReplyInput, GmailMessage } from "./types.js";

/**
 * Raw implementation of gmail.awaitReply — a durable human wait.
 *
 * SDK 0.6.0 has no native sleep/await, so this is a poll-with-retry: it throws
 * when no matching reply is present yet, and the durable `AWAIT_REPLY_RETRY`
 * policy re-runs it until a human replies (or the retries are exhausted).
 */
export async function awaitReplyImpl(
  ctx: TaskContext,
  input: AwaitReplyInput,
  deps: GmailDeps = defaultDeps,
): Promise<GmailMessage> {
  return pollUntil(
    () =>
      deps.gmail.findReply({
        threadId: input.threadId,
        query: input.query,
        afterEpoch: input.afterEpoch,
      }),
    `No reply yet for ${input.threadId ?? input.query ?? "the query"}`,
  );
}

/** Block until a matching reply appears. */
export const awaitReply = task(
  { name: "gmail.awaitReply", retry: AWAIT_REPLY_RETRY },
  awaitReplyImpl,
);
