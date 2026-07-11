import { throwIfNotOk, type FetchLike } from "@render-lab/tasks-core";
import type {
  AddContactInput,
  AudienceDTO,
  CreateBroadcastInput,
  DeliveryStatusResult,
  ReplyDTO,
  SendBroadcastInput,
  SendInput,
} from "./types.js";

export type { FetchLike };

/** The slice of an email provider the tasks need. Impls depend on this port; tests fake it. */
export interface EmailPort {
  send(msg: SendInput): Promise<{ id: string | null; delivered: boolean }>;
  /** Batch-send messages in one call. Returns provider ids in order. */
  sendBatch(msgs: SendInput[]): Promise<{ ids: string[] }>;
  /** Create a broadcast against an audience. Requires a key (no console fallback). */
  createBroadcast(input: CreateBroadcastInput): Promise<{ id: string }>;
  /** Send (or schedule) a previously created broadcast. Requires a key. */
  sendBroadcast(input: SendBroadcastInput): Promise<{ id: string }>;
  /** Add a contact to an audience. Requires a key. */
  addContact(input: AddContactInput): Promise<{ id: string }>;
  /** List the account's audiences. Requires a key. */
  listAudiences(): Promise<AudienceDTO[]>;
  /** Fetch the latest delivery status of a sent message. Requires a key. */
  getDeliveryStatus(id: string): Promise<DeliveryStatusResult>;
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

  // Management/read operations (broadcasts, contacts, audiences, status) have no
  // meaningful console equivalent — they must return real provider data — so they
  // fail close with a clear message when the key is unset, rather than fall back.
  const requireKey = (op: string): string => {
    const key = env.RESEND_API_KEY;
    if (!key) throw new Error(`RESEND_API_KEY required for ${op}`);
    return key;
  };
  const authHeaders = (key: string): Record<string, string> => ({
    "content-type": "application/json",
    authorization: `Bearer ${key}`,
  });
  /** Map a SendInput to Resend's snake_cased email payload. */
  const toEmailBody = (msg: SendInput) => ({
    to: msg.to,
    from: msg.from,
    subject: msg.subject,
    ...(msg.text !== undefined ? { text: msg.text } : {}),
    ...(msg.html !== undefined ? { html: msg.html } : {}),
    ...(msg.replyTo !== undefined ? { reply_to: msg.replyTo } : {}),
    ...(msg.headers !== undefined ? { headers: msg.headers } : {}),
  });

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
        headers: authHeaders(key),
        body: JSON.stringify(toEmailBody(msg)),
      });
      await throwIfNotOk(res, "Resend send");
      const data = await res.json();
      return { id: data?.id ?? null, delivered: true };
    },

    async sendBatch(msgs) {
      const key = env.RESEND_API_KEY;
      if (!key) {
        // Mirror send()'s console fallback — a batch of demo emails logs and
        // returns no ids, so a workflow runs end-to-end with zero email setup.
        for (const msg of msgs) {
          const to = Array.isArray(msg.to) ? msg.to.join(", ") : msg.to;
          console.log(`[email ${to}] ${msg.subject}`);
        }
        return { ids: [] };
      }
      const res = await doFetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: authHeaders(key),
        body: JSON.stringify(msgs.map(toEmailBody)),
      });
      await throwIfNotOk(res, "Resend sendBatch");
      const data = await res.json();
      const items: unknown[] = Array.isArray(data?.data) ? data.data : [];
      const ids = items
        .map((d) => (d as { id?: unknown } | null)?.id)
        .filter((id): id is string => typeof id === "string");
      return { ids };
    },

    async createBroadcast(input) {
      const key = requireKey("resend.createBroadcast");
      const res = await doFetch("https://api.resend.com/broadcasts", {
        method: "POST",
        headers: authHeaders(key),
        body: JSON.stringify({
          audience_id: input.audienceId,
          from: input.from,
          subject: input.subject,
          ...(input.html !== undefined ? { html: input.html } : {}),
          ...(input.text !== undefined ? { text: input.text } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.replyTo !== undefined ? { reply_to: input.replyTo } : {}),
        }),
      });
      await throwIfNotOk(res, "Resend createBroadcast");
      const data = await res.json();
      return { id: data?.id ?? "" };
    },

    async sendBroadcast(input) {
      const key = requireKey("resend.sendBroadcast");
      const res = await doFetch(
        `https://api.resend.com/broadcasts/${input.id}/send`,
        {
          method: "POST",
          headers: authHeaders(key),
          body: JSON.stringify(
            input.scheduledAt !== undefined
              ? { scheduled_at: input.scheduledAt }
              : {},
          ),
        },
      );
      await throwIfNotOk(res, "Resend sendBroadcast");
      const data = await res.json();
      return { id: data?.id ?? input.id };
    },

    async addContact(input) {
      const key = requireKey("resend.addContact");
      const res = await doFetch(
        `https://api.resend.com/audiences/${input.audienceId}/contacts`,
        {
          method: "POST",
          headers: authHeaders(key),
          body: JSON.stringify({
            email: input.email,
            ...(input.firstName !== undefined
              ? { first_name: input.firstName }
              : {}),
            ...(input.lastName !== undefined
              ? { last_name: input.lastName }
              : {}),
            ...(input.unsubscribed !== undefined
              ? { unsubscribed: input.unsubscribed }
              : {}),
          }),
        },
      );
      await throwIfNotOk(res, "Resend addContact");
      const data = await res.json();
      return { id: data?.id ?? "" };
    },

    async listAudiences() {
      const key = requireKey("resend.listAudiences");
      const res = await doFetch("https://api.resend.com/audiences", {
        method: "GET",
        headers: authHeaders(key),
      });
      await throwIfNotOk(res, "Resend listAudiences");
      const data = await res.json();
      const items: unknown[] = Array.isArray(data?.data) ? data.data : [];
      return items.map((a) => {
        const audience = (a ?? {}) as { id?: unknown; name?: unknown };
        return {
          id: typeof audience.id === "string" ? audience.id : "",
          name: typeof audience.name === "string" ? audience.name : "",
        };
      });
    },

    async getDeliveryStatus(id) {
      const key = requireKey("resend.getDeliveryStatus");
      const res = await doFetch(`https://api.resend.com/emails/${id}`, {
        method: "GET",
        headers: authHeaders(key),
      });
      await throwIfNotOk(res, "Resend getDeliveryStatus");
      const data = await res.json();
      const lastEvent: string | undefined =
        typeof data?.last_event === "string" ? data.last_event : undefined;
      return {
        id: typeof data?.id === "string" ? data.id : id,
        status: lastEvent ?? "unknown",
        ...(lastEvent !== undefined ? { lastEvent } : {}),
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: EmailDeps = {
  email: resendPort(),
};
