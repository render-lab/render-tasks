import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type DiscordDeps } from "./client.js";
import { DISCORD_RETRY } from "./retry.js";
import type { AddReactionInput, AddReactionResult } from "./types.js";

/** Raw implementation of discord.addReaction. */
export async function addReactionImpl(
  input: AddReactionInput,
  deps: DiscordDeps = defaultDeps,
): Promise<AddReactionResult> {
  await deps.discord.addReaction(input.channelId, input.messageId, input.emoji);
  return { ok: true };
}

/** discord.addReaction — react to a message as the bot (bot token). */
export const addReaction = task(
  { name: "discord.addReaction", retry: DISCORD_RETRY },
  addReactionImpl,
);
