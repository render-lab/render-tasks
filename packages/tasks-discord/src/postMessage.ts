import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DiscordDeps } from "./client.js";
import { DISCORD_RETRY } from "./retry.js";
import type { MessageRef, PostMessageInput } from "./types.js";

/** Raw implementation of discord.postMessage. */
export async function postMessageImpl(
  ctx: TaskContext,
  input: PostMessageInput,
  deps: DiscordDeps = defaultDeps,
): Promise<MessageRef> {
  const { id } = await deps.discord.postMessage(
    input.channelId,
    input.content,
    input.components,
  );
  return { messageId: id, channelId: input.channelId };
}

/** Post a message to a channel (bot token). */
export const postMessage = task(
  { name: "discord.postMessage", retry: DISCORD_RETRY },
  postMessageImpl,
);
