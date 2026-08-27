import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DiscordDeps } from "./client.js";
import { DISCORD_RETRY } from "./retry.js";
import type {
  CreateWebhookMessageInput,
  CreateWebhookMessageResult,
} from "./types.js";

/** Raw implementation of discord.createWebhookMessage. */
export async function createWebhookMessageImpl(
  ctx: TaskContext,
  input: CreateWebhookMessageInput,
  deps: DiscordDeps = defaultDeps,
): Promise<CreateWebhookMessageResult> {
  await deps.discord.postWebhook(input.webhookUrl, {
    content: input.content,
    ...(input.username ? { username: input.username } : {}),
  });
  return { ok: true };
}

/**
 * Post to an arbitrary Discord webhook URL.
 *
 * This targets a full webhook URL rather than the bot API, so it needs no bot
 * token; the URL itself carries the credential.
 */
export const createWebhookMessage = task(
  { name: "discord.createWebhookMessage", retry: DISCORD_RETRY },
  createWebhookMessageImpl,
);
