import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type { Json } from "./types.js";

export type { FetchLike };

/** The slice of the Discord REST API the tasks need. Impls depend on this port; tests fake it. */
export interface DiscordPort {
  postMessage(
    channelId: string,
    content: string,
    components?: Json[],
  ): Promise<{ id: string }>;
  createThread(
    channelId: string,
    name: string,
    messageId?: string,
  ): Promise<{ id: string }>;
  editMessage(
    channelId: string,
    messageId: string,
    content: string,
    components?: Json[],
  ): Promise<{ id: string }>;
  addReaction(
    channelId: string,
    messageId: string,
    emoji: string,
  ): Promise<void>;
  /** Read the users who reacted with `emoji` on a message (REST-readable). */
  getReactionUsers(
    channelId: string,
    messageId: string,
    emoji: string,
  ): Promise<Array<{ id: string }>>;
  /** Post to an arbitrary Discord webhook URL (no bot token). */
  postWebhook(url: string, body: Record<string, unknown>): Promise<void>;
  listMessages(
    channelId: string,
    limit?: number,
  ): Promise<Array<{ id: string; authorId: string; content: string; timestamp: string }>>;
}

/**
 * Optional interaction source that `discord.awaitButton` polls for a click.
 *
 * A standalone bot cannot recover past button-click interactions from the REST
 * API — a gateway/interaction endpoint must record them somewhere the task can
 * read. So there is no default; inject `deps.interactions` with a port backed by
 * your own interaction store (POC limitation, mirrors `email.awaitReply`).
 */
export interface InteractionPort {
  findClick(
    messageId: string,
    customId?: string,
  ): Promise<{ userId: string; customId: string } | null>;
}

export interface DiscordDeps {
  discord: DiscordPort;
  /** Present when an interaction store is configured; required by `discord.awaitButton`. */
  interactions?: InteractionPort;
}

/** Assert the interaction port is available, failing close with a clear message. */
export function requireInteractions(deps: DiscordDeps): InteractionPort {
  if (!deps.interactions) {
    throw new Error(
      "awaitButton: no interaction source configured. Inject deps.interactions " +
        "with an InteractionPort (POC limitation: a standalone bot cannot recover " +
        "button clicks from the REST API).",
    );
  }
  return deps.interactions;
}

const BASE_URL = "https://discord.com/api/v10";

/**
 * Default Discord port backed by a bot token (`DISCORD_BOT_TOKEN`).
 *
 * The token is read lazily on first call (never at import), so pulling in the
 * package does not require the secret until a task runs. When the token is unset
 * the port throws a clear error on first use (fail-close per ADR-0007). A
 * non-ok response also throws, so the durable retry fires.
 */
export function botPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): DiscordPort {
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.DISCORD_BOT_TOKEN;
    if (!t) {
      throw new Error(
        "DISCORD_BOT_TOKEN is required for the bot-token Discord tasks " +
          "(discord.postMessage, discord.editMessage, discord.addReaction, " +
          "discord.awaitReaction, discord.listMessages, discord.createThread).",
      );
    }
    return t;
  };

  const { call } = createHttpClient({
    baseUrl: BASE_URL,
    auth: () => ({ authorization: `Bot ${token()}` }),
    label: "Discord API",
    fetchImpl: opts.fetchImpl,
  });

  // A separate client for arbitrary webhook URLs: no bot token, and the full
  // URL is passed as the path against an empty base.
  const { call: callAbsolute } = createHttpClient({
    baseUrl: "",
    label: "Discord webhook",
    fetchImpl: opts.fetchImpl,
  });

  const post = (path: string, body: Record<string, unknown>) =>
    call(path, { method: "POST", body });

  return {
    async postMessage(channelId, content, components) {
      const data = await post(`/channels/${channelId}/messages`, {
        content,
        ...(components ? { components } : {}),
      });
      return { id: data.id };
    },
    async createThread(channelId, name, messageId) {
      // A message-anchored thread posts under the message; a standalone thread
      // is created directly on the channel.
      const path = messageId
        ? `/channels/${channelId}/messages/${messageId}/threads`
        : `/channels/${channelId}/threads`;
      const data = await post(path, {
        name,
        ...(messageId ? {} : { type: 11 }),
      });
      return { id: data.id };
    },
    async editMessage(channelId, messageId, content, components) {
      const data = await call(`/channels/${channelId}/messages/${messageId}`, {
        method: "PATCH",
        body: { content, ...(components ? { components } : {}) },
      });
      return { id: data.id };
    },
    async addReaction(channelId, messageId, emoji) {
      // Reacting as the bot returns 204 No Content — read as text so the empty
      // body is not parsed as JSON.
      await call(
        `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(
          emoji,
        )}/@me`,
        { method: "PUT", responseType: "text" },
      );
    },
    async getReactionUsers(channelId, messageId, emoji) {
      const users = await call(
        `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(
          emoji,
        )}`,
      );
      return (users as Array<{ id: string }>).map((u) => ({ id: u.id }));
    },
    async postWebhook(url, body) {
      // Webhook posts return 204 No Content — read as text, not JSON.
      await callAbsolute(url, { method: "POST", body, responseType: "text" });
    },
    async listMessages(channelId, limit) {
      const messages = await call(
        `/channels/${channelId}/messages?limit=${limit ?? 50}`,
      );
      return (
        messages as Array<{
          id: string;
          author: { id: string };
          content: string;
          timestamp: string;
        }>
      ).map((m) => ({
        id: m.id,
        authorId: m.author.id,
        content: m.content,
        timestamp: m.timestamp,
      }));
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: DiscordDeps = {
  discord: botPort(),
  // No default interaction source — `discord.awaitButton` requires injection.
};
