import { throwIfNotOk } from "@render-lab/tasks-core";
import type {
  ChannelMessage,
  PermalinkResult,
  ScheduleMessageResult,
  SlackAttachment,
  SlackBlock,
  ThreadRef,
  UploadFileResult,
} from "./types.js";

/** The slice of Slack the tasks need. Impls depend on this port; tests fake it. */
export interface SlackPort {
  post(payload: {
    text: string;
    blocks?: SlackBlock[];
    attachments?: SlackAttachment[];
    username?: string;
    channel?: string;
    unfurlLinks?: boolean;
    unfurlMedia?: boolean;
  }): Promise<boolean>;
}

/** A single reaction on a message, as returned by `reactions.get`. */
export interface SlackReaction {
  name: string;
  users: string[];
}

/** A single threaded reply, as returned by `conversations.replies`. */
export interface SlackReply {
  user: string;
  text: string;
  ts: string;
}

/**
 * The slice of the Slack **Web API** the P1 tasks need (openThread,
 * updateMessage, awaitReaction, uploadFile). Unlike the incoming webhook, these
 * require a bot token; impls depend on this port and tests fake it.
 */
export interface SlackWebPort {
  /** Post a channel-targeted message via chat.postMessage, returning its ts. */
  postMessage(input: {
    channel: string;
    text: string;
    blocks?: SlackBlock[];
    unfurlLinks?: boolean;
    unfurlMedia?: boolean;
  }): Promise<ThreadRef>;
  postThreaded(input: {
    channel: string;
    text: string;
    threadTs?: string;
  }): Promise<ThreadRef>;
  update(input: {
    channel: string;
    ts: string;
    text: string;
    blocks?: SlackBlock[];
  }): Promise<ThreadRef>;
  getReactions(channel: string, ts: string): Promise<SlackReaction[]>;
  uploadFile(input: {
    channel: string;
    filename: string;
    content: string;
    title?: string;
    threadTs?: string;
  }): Promise<UploadFileResult>;
  /** Replies in a thread (excluding the parent), oldest first. */
  getThreadReplies(channel: string, threadTs: string): Promise<SlackReply[]>;
  addReaction(input: {
    channel: string;
    ts: string;
    emoji: string;
  }): Promise<{ ok: true }>;
  scheduleMessage(input: {
    channel: string;
    text: string;
    postAt: number;
  }): Promise<ScheduleMessageResult>;
  getChannelHistory(channel: string, limit?: number): Promise<ChannelMessage[]>;
  getPermalink(channel: string, ts: string): Promise<PermalinkResult>;
}

export interface SlackDeps {
  slack: SlackPort;
  /** Present when a Web API bot token is configured; required by the P1 tasks. */
  web?: SlackWebPort;
}

/** Assert the Web API port is available, failing close with a clear message. */
export function requireWeb(deps: SlackDeps): SlackWebPort {
  if (!deps.web) {
    throw new Error(
      "Slack Web API port is not configured. Set SLACK_BOT_TOKEN (or inject deps.web).",
    );
  }
  return deps.web;
}

/** Minimal fetch shape the webhook port uses (keeps the port unit-testable). */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/**
 * Snake-case the unfurl flags for the wire, omitting each one when unset.
 * Keyed off `undefined` rather than falsiness, since `false` is the value a
 * caller sends to suppress previews.
 */
function unfurlKeys(input: {
  unfurlLinks?: boolean;
  unfurlMedia?: boolean;
}): Record<string, boolean> {
  return {
    ...(input.unfurlLinks === undefined ? {} : { unfurl_links: input.unfurlLinks }),
    ...(input.unfurlMedia === undefined ? {} : { unfurl_media: input.unfurlMedia }),
  };
}

/**
 * Default Slack port backed by an incoming webhook (`SLACK_WEBHOOK_URL`).
 *
 * When no webhook is configured it logs to the console and returns
 * `delivered: false` — so the demo workflow runs end-to-end with zero Slack
 * setup, and only "real delivery vs. not" changes when you add the secret.
 */
export function webhookPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): SlackPort {
  const doFetch = opts.fetchImpl ?? fetch;
  const env = opts.env ?? process.env;

  return {
    async post(payload) {
      const url = env.SLACK_WEBHOOK_URL;
      if (!url) {
        console.log(
          `[slack${payload.channel ? ` ${payload.channel}` : ""}] ${payload.text}`,
        );
        return false;
      }
      const res = await doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: payload.text,
          blocks: payload.blocks,
          attachments: payload.attachments,
          username: payload.username,
          ...unfurlKeys(payload),
        }),
      });
      await throwIfNotOk(res, "Slack webhook");
      return true;
    },
  };
}

/** Minimal fetch shape the Web API port uses (JSON responses). */
export type WebFetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

/**
 * Default Slack Web API port backed by a bot token (`SLACK_BOT_TOKEN`).
 *
 * The token is read lazily on first call (never at import), so pulling in the
 * package for the webhook `postMessage` task does not require a bot token. When
 * the token is unset the port throws a clear error on first use (fail-close per
 * ADR-0007). A `{ ok: false }` response also throws, so the durable retry fires.
 */
export function webApiPort(
  opts: { fetchImpl?: WebFetchLike; env?: NodeJS.ProcessEnv } = {},
): SlackWebPort {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as WebFetchLike);
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.SLACK_BOT_TOKEN;
    if (!t) {
      throw new Error(
        "SLACK_BOT_TOKEN is required for the Slack Web API tasks " +
          "(slack.openThread, updateMessage, awaitReaction, uploadFile, " +
          "awaitReply, addReaction, scheduleMessage, listChannelHistory, getPermalink).",
      );
    }
    return t;
  };

  const call = async (
    method: string,
    body: Record<string, unknown> | URLSearchParams,
    verb: "GET" | "POST" = "POST",
  ): Promise<any> => {
    const url = `https://slack.com/api/${method}`;
    const authorization = `Bearer ${token()}`;
    const form = body instanceof URLSearchParams;
    const res = verb === "GET"
      ? await doFetch(`${url}?${body}`, { method: verb, headers: { authorization } })
      : await doFetch(url, {
          method: verb,
          headers: {
            authorization,
            "content-type": form
              ? "application/x-www-form-urlencoded; charset=utf-8"
              : "application/json; charset=utf-8",
          },
          body: form ? body.toString() : JSON.stringify(body),
        });
    await throwIfNotOk(res, `Slack API ${method}`);
    const data = await res.json();
    if (!data?.ok) {
      throw new Error(`Slack API ${method} error: ${data?.error ?? "unknown"}`);
    }
    return data;
  };

  return {
    async postMessage(input) {
      const data = await call("chat.postMessage", {
        channel: input.channel,
        text: input.text,
        ...(input.blocks ? { blocks: input.blocks } : {}),
        ...unfurlKeys(input),
      });
      return { channel: data.channel, ts: data.ts };
    },
    async postThreaded(input) {
      const data = await call("chat.postMessage", {
        channel: input.channel,
        text: input.text,
        ...(input.threadTs ? { thread_ts: input.threadTs } : {}),
      });
      return { channel: data.channel, ts: data.ts };
    },
    async update(input) {
      const data = await call("chat.update", {
        channel: input.channel,
        ts: input.ts,
        text: input.text,
        ...(input.blocks ? { blocks: input.blocks } : {}),
      });
      return { channel: data.channel, ts: data.ts };
    },
    async getReactions(channel, ts) {
      const data = await call(
        "reactions.get",
        new URLSearchParams({ channel, timestamp: ts, full: "true" }),
        "GET",
      );
      const reactions: Array<{ name: string; users?: string[] }> =
        data.message?.reactions ?? [];
      return reactions.map((r) => ({ name: r.name, users: r.users ?? [] }));
    },
    async getThreadReplies(channel, threadTs) {
      const data = await call(
        "conversations.replies",
        new URLSearchParams({ channel, ts: threadTs }),
        "GET",
      );
      const messages: Array<{ user?: string; text?: string; ts?: string }> =
        data.messages ?? [];
      // The parent is the first message; return only the actual replies.
      return messages
        .filter((m) => m.ts !== threadTs)
        .map((m) => ({
          user: m.user ?? "",
          text: m.text ?? "",
          ts: m.ts ?? "",
        }));
    },
    async addReaction(input) {
      await call("reactions.add", {
        channel: input.channel,
        timestamp: input.ts,
        name: input.emoji,
      });
      return { ok: true };
    },
    async scheduleMessage(input) {
      const data = await call("chat.scheduleMessage", {
        channel: input.channel,
        text: input.text,
        post_at: input.postAt,
      });
      return {
        scheduledMessageId: data.scheduled_message_id,
        channel: data.channel,
        postAt: data.post_at,
      };
    },
    async getChannelHistory(channel, limit) {
      const data = await call(
        "conversations.history",
        new URLSearchParams({ channel, ...(limit ? { limit: String(limit) } : {}) }),
        "GET",
      );
      const messages: Array<{ ts?: string; user?: string; text?: string }> =
        data.messages ?? [];
      return messages.map((m) => ({
        ts: m.ts ?? "",
        user: m.user ?? "",
        text: m.text ?? "",
      }));
    },
    async getPermalink(channel, ts) {
      const data = await call(
        "chat.getPermalink",
        new URLSearchParams({ channel, message_ts: ts }),
        "GET",
      );
      return { permalink: data.permalink };
    },
    async uploadFile(input) {
      const { upload_url, file_id } = await call(
        "files.getUploadURLExternal",
        new URLSearchParams({
          filename: input.filename,
          length: String(new TextEncoder().encode(input.content).length),
        }),
      );
      if (!file_id || !upload_url?.startsWith("https://")) {
        throw new Error("Slack API returned incomplete upload details");
      }
      // The upload URL is already signed. Never send the bot token here.
      const upload = await doFetch(upload_url, {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: input.content,
      });
      if (!upload.ok) throw new Error(`Slack file upload HTTP ${upload.status}`);
      const result = await call("files.completeUploadExternal", {
        files: [{ id: file_id, ...(input.title ? { title: input.title } : {}) }],
        channel_id: input.channel,
        ...(input.threadTs ? { thread_ts: input.threadTs } : {}),
      });
      const file = result.files?.[0];
      if (file?.id !== file_id) throw new Error("Slack did not confirm the uploaded file");
      return { fileId: file.id, permalink: file.permalink };
    },
  };
}

/** Default deps used by the wrapped tasks in production. `web` is a lazy getter so
 *  the token is only required when the Web API is actually used, and postMessage
 *  can detect whether a bot token is configured (present → route channel-targeted
 *  posts through the Web API; absent → fall back to the webhook). */
export const defaultDeps: SlackDeps = {
  slack: webhookPort(),
  get web(): SlackWebPort | undefined {
    return process.env.SLACK_BOT_TOKEN ? webApiPort() : undefined;
  },
};
