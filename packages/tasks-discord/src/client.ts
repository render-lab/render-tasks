import type { Json } from "./types.js";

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

/** Minimal fetch shape the Discord port uses (JSON responses). */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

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
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.DISCORD_BOT_TOKEN;
    if (!t) {
      throw new Error(
        "DISCORD_BOT_TOKEN is required for the Discord tasks " +
          "(discord.postMessage, discord.createThread).",
      );
    }
    return t;
  };

  const call = async (
    path: string,
    body: Record<string, unknown>,
  ): Promise<any> => {
    const res = await doFetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bot ${token()}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Discord API ${path} failed: ${res.status} ${detail}`.trim());
    }
    return res.json();
  };

  return {
    async postMessage(channelId, content, components) {
      const data = await call(`/channels/${channelId}/messages`, {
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
      const data = await call(path, {
        name,
        ...(messageId ? {} : { type: 11 }),
      });
      return { id: data.id };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: DiscordDeps = {
  discord: botPort(),
  // No default interaction source — `discord.awaitButton` requires injection.
};
