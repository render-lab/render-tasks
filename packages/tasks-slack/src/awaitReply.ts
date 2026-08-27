import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { AWAIT_RETRY } from "./retry.js";
import type { AwaitReplyInput, ReplyResult } from "./types.js";

/**
 * Raw implementation of slack.awaitReply — a durable wait on a threaded reply.
 *
 * SDK 0.6.0 has no native sleep/await, so this is a poll-with-retry: it throws
 * when no reply has appeared under the thread anchor yet, and the durable
 * `AWAIT_RETRY` policy re-runs it until a human replies (or the retries are
 * exhausted).
 */
export async function awaitReplyImpl(
  ctx: TaskContext,
  input: AwaitReplyInput,
  deps: SlackDeps = defaultDeps,
): Promise<ReplyResult> {
  const web = requireWeb(deps);
  const reply = await pollUntil(
    async () => {
      const replies = await web.getThreadReplies(input.channel, input.threadTs);
      return replies[0];
    },
    `No reply yet on thread ${input.channel}/${input.threadTs}`,
  );
  return {
    channel: input.channel,
    threadTs: input.threadTs,
    user: reply.user,
    text: reply.text,
    ts: reply.ts,
  };
}

/** Block until a reply appears in a thread. */
export const awaitReply = task(
  { name: "slack.awaitReply", retry: AWAIT_RETRY },
  awaitReplyImpl,
);
