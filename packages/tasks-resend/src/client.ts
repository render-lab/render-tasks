import { throwIfNotOk, type FetchLike } from "@render-lab/tasks-core";
import type { ReplyDTO, SendInput } from "./types.js";

export type { FetchLike };

/** The slice of an email provider the tasks need. Impls depend on this port; tests fake it. */
export interface EmailPort {
  send(msg: SendInput): Promise<{ id: string | null; delivered: boolean }>;
}

/** Optional inbox port that `resend.awaitReply` polls for a matching reply. */
export interface InboxPort {
  findReply(input: {
    toAddress: string;
    correlationId: string;
    sinceISO?: string;
  }): Promise<ReplyDTO | null>;
}

export interface EmailDeps {
  email: EmailPort;
  /** Present when an inbox is configured; required by `resend.awaitReply`. */
  inbox?: InboxPort;
}

/** Assert the inbox port is available, failing close with a clear message. */
export function requireInbox(deps: EmailDeps): InboxPort {
  if (!deps.inbox) {
    throw new Error(
      "No inbox configured for resend.awaitReply. Inject deps.inbox with an " +
        "InboxPort (POC limitation: there is no default inbox provider).",
    );
  }
  return deps.inbox;
}

/**
 * Default email port backed by Resend (`RESEND_API_KEY`).
 *
 * The key is read lazily on first call (never at import). When no key is
 * configured it logs to the console and returns `{ id: null, delivered: false }`
 * — so a demo workflow runs end-to-end with zero email setup, and only "real
 * delivery vs. not" changes when you add the secret (mirrors the Slack webhook
 * fallback). A non-ok Resend response throws, so the durable retry fires.
 */
export function resendPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): EmailPort {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  return {
    async send(msg) {
      const key = env.RESEND_API_KEY;
      if (!key) {
        const to = Array.isArray(msg.to) ? msg.to.join(", ") : msg.to;
        console.log(`[email ${to}] ${msg.subject}`);
        return { id: null, delivered: false };
      }
      const res = await doFetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          to: msg.to,
          from: msg.from,
          subject: msg.subject,
          ...(msg.text !== undefined ? { text: msg.text } : {}),
          ...(msg.html !== undefined ? { html: msg.html } : {}),
          ...(msg.replyTo !== undefined ? { reply_to: msg.replyTo } : {}),
          ...(msg.headers !== undefined ? { headers: msg.headers } : {}),
        }),
      });
      await throwIfNotOk(res, "Resend send");
      const data = await res.json();
      return { id: data?.id ?? null, delivered: true };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: EmailDeps = {
  email: resendPort(),
};
