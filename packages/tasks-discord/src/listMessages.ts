import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DiscordDeps } from "./client.js";
import { DISCORD_RETRY } from "./retry.js";
import type { DiscordMessage, ListMessagesInput } from "./types.js";

/** Raw implementation of discord.listMessages. */
export async function listMessagesImpl(
  ctx: TaskContext,
  input: ListMessagesInput,
  deps: DiscordDeps = defaultDeps,
): Promise<DiscordMessage[]> {
  return deps.discord.listMessages(input.channelId, input.limit);
}

/** Read recent messages from a channel (bot token). */
export const listMessages = task(
  { name: "discord.listMessages", retry: DISCORD_RETRY },
  listMessagesImpl,
);
