import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DiscordDeps } from "./client.js";
import { DISCORD_RETRY } from "./retry.js";
import type { EditMessageInput, EditMessageResult } from "./types.js";

/** Raw implementation of discord.editMessage. */
export async function editMessageImpl(
  ctx: TaskContext,
  input: EditMessageInput,
  deps: DiscordDeps = defaultDeps,
): Promise<EditMessageResult> {
  const { id } = await deps.discord.editMessage(
    input.channelId,
    input.messageId,
    input.content,
    input.components,
  );
  return { id };
}

/** Edit an existing message's content/components (bot token). */
export const editMessage = task(
  { name: "discord.editMessage", retry: DISCORD_RETRY },
  editMessageImpl,
);
