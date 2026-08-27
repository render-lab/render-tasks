import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DiscordDeps } from "./client.js";
import { DISCORD_RETRY } from "./retry.js";
import type { CreateThreadInput, ThreadRef } from "./types.js";

/** Raw implementation of discord.createThread. */
export async function createThreadImpl(
  ctx: TaskContext,
  input: CreateThreadInput,
  deps: DiscordDeps = defaultDeps,
): Promise<ThreadRef> {
  const { id } = await deps.discord.createThread(
    input.channelId,
    input.name,
    input.messageId,
  );
  return { threadId: id };
}

/** Create a thread on a channel or from a message. */
export const createThread = task(
  { name: "discord.createThread", retry: DISCORD_RETRY },
  createThreadImpl,
);
