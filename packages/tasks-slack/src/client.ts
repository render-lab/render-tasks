import type { SlackAttachment, SlackBlock } from "./types.js";

/** The slice of Slack the tasks need. Impls depend on this port; tests fake it. */
export interface SlackPort {
  post(payload: {
    text: string;
    blocks?: SlackBlock[];
    attachments?: SlackAttachment[];
    username?: string;
    channel?: string;
  }): Promise<boolean>;
}

export interface SlackDeps {
  slack: SlackPort;
}

/** Minimal fetch shape the webhook port uses (keeps the port unit-testable). */
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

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
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`Slack webhook failed: ${res.status} ${detail}`.trim());
      }
      return true;
    },
  };
}

/** Default deps used by the wrapped task in production. */
export const defaultDeps: SlackDeps = { slack: webhookPort() };
