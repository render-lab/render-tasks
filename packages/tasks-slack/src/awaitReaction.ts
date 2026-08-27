import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, requireWeb, type SlackDeps } from "./client.js";
import { AWAIT_RETRY } from "./retry.js";
import type { AwaitReactionInput, ReactionResult } from "./types.js";

/**
 * Raw implementation of slack.awaitReaction — a durable human wait.
 *
 * SDK 0.6.0 has no native sleep/await, so this is a poll-with-retry: it throws
 * when the awaited reaction is not present yet, and the durable `AWAIT_RETRY`
 * policy re-runs it until a human reacts (or the retries are exhausted).
 */
export async function awaitReactionImpl(
  ctx: TaskContext,
  input: AwaitReactionInput,
  deps: SlackDeps = defaultDeps,
): Promise<ReactionResult> {
  const web = requireWeb(deps);
  const match = await pollUntil(
    async () => {
      const reactions = await web.getReactions(input.channel, input.ts);
      return input.emoji
        ? reactions.find((r) => r.name === input.emoji)
        : reactions[0];
    },
    input.emoji
      ? `No ${input.emoji} reaction yet on ${input.channel}/${input.ts}`
      : `No reaction yet on ${input.channel}/${input.ts}`,
  );
  return {
    channel: input.channel,
    ts: input.ts,
    emoji: match.name,
    users: match.users,
  };
}

/** Block until a matching reaction appears. */
export const awaitReaction = task(
  { name: "slack.awaitReaction", retry: AWAIT_RETRY },
  awaitReactionImpl,
);
