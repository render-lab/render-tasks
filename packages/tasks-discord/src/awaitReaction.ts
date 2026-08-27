import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { pollUntil } from "@render-lab/tasks-core";
import { defaultDeps, type DiscordDeps } from "./client.js";
import { AWAIT_REACTION_RETRY } from "./retry.js";
import type { AwaitReactionInput, AwaitReactionResult } from "./types.js";

/**
 * Raw implementation of discord.awaitReaction — a durable human wait.
 *
 * Unlike `awaitButton`, reactions are readable from the REST API, so this needs
 * no injected interaction store: it polls the message's reactions via the
 * `DiscordPort`. SDK 0.6.0 has no native sleep/await, so this is a
 * poll-with-retry: it throws when no matching reaction is present yet, and the
 * durable `AWAIT_REACTION_RETRY` policy re-runs it until a human reacts (or the
 * retries are exhausted).
 */
export async function awaitReactionImpl(
  ctx: TaskContext,
  input: AwaitReactionInput,
  deps: DiscordDeps = defaultDeps,
): Promise<AwaitReactionResult> {
  const hit = await pollUntil(
    async () => {
      const users = await deps.discord.getReactionUsers(
        input.channelId,
        input.messageId,
        input.emoji,
      );
      const match = input.userId
        ? users.find((u) => u.id === input.userId)
        : users[0];
      return match ? { userId: match.id } : null;
    },
    `awaitReaction: no ${input.emoji} reaction yet on ${input.channelId}/${input.messageId}${
      input.userId ? ` from ${input.userId}` : ""
    }`,
  );
  return { reacted: true, userId: hit.userId };
}

/** Block until a matching reaction appears. */
export const awaitReaction = task(
  { name: "discord.awaitReaction", retry: AWAIT_REACTION_RETRY },
  awaitReactionImpl,
);
