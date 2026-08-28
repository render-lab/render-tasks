import {
  createHttpClient,
  googleAccessToken,
  type FetchLike,
} from "@render-lab/tasks-core";
import type {
  GmailFullMessage,
  GmailMessage,
  GmailThread,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of Gmail the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation is `fetch`-backed. Every
 * method returns a JSON-serializable DTO — never a raw Gmail API response.
 */
export interface GmailPort {
  search(query: string, limit: number): Promise<GmailMessage[]>;
  getMessage(id: string): Promise<GmailMessage>;
  getFullMessage(id: string): Promise<GmailFullMessage>;
  getThread(id: string): Promise<GmailThread>;
  createDraft(
    to: string,
    subject: string,
    body: string,
  ): Promise<{ id: string }>;
  send(to: string, subject: string, body: string): Promise<{ id: string }>;
  reply(
    messageId: string,
    body: string,
  ): Promise<{ id: string; threadId: string }>;
  forward(
    messageId: string,
    to: string,
    note?: string,
  ): Promise<{ id: string; threadId: string }>;
  modifyLabels(id: string, add: string[], remove: string[]): Promise<void>;
  /** Same as modifyLabels, but across every message in a thread. */
  modifyThreadLabels(
    threadId: string,
    add: string[],
    remove: string[],
  ): Promise<void>;
  createLabel(name: string): Promise<{ id: string; name: string }>;
  /** Every label on the account, so a name can be resolved to the id modify needs. */
  listLabels(): Promise<{ id: string; name: string }[]>;
  /**
   * Create a draft that threads into an existing conversation. Derives the
   * threading headers from `messageId`, or from the thread's newest inbound
   * message when it is omitted.
   */
  createDraftInThread(
    threadId: string,
    body: string,
    messageId?: string,
    from?: string,
  ): Promise<{ id: string; threadId: string; messageId?: string }>;
  archive(id: string): Promise<{ id: string }>;
  trash(id: string): Promise<{ id: string }>;
  /**
   * Find the newest message matching a thread/query since `afterEpoch` (ms), or
   * `null` if none — the presence check behind the `gmail.awaitReply` poll.
   */
  findReply(opts: {
    threadId?: string;
    query?: string;
    afterEpoch?: number;
  }): Promise<GmailMessage | null>;
}

export interface GmailDeps {
  gmail: GmailPort;
}

/** A raw Gmail MIME part (payload node) as returned by users.messages.get. */
interface RawPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: RawPart[];
}

/** A raw Gmail message as returned by users.messages.get. */
interface RawGmailMessage {
  id?: string;
  threadId?: string;
  snippet?: string;
  payload?: {
    headers?: Array<{ name?: string; value?: string }>;
    mimeType?: string;
    body?: { data?: string };
    parts?: RawPart[];
  };
}

function header(raw: RawGmailMessage, name: string): string {
  const headers = raw.payload?.headers ?? [];
  const found = headers.find(
    (h) => (h.name ?? "").toLowerCase() === name.toLowerCase(),
  );
  return found?.value ?? "";
}

/** Flatten a raw Gmail message into our JSON-serializable DTO. */
export function toGmailMessage(raw: RawGmailMessage): GmailMessage {
  return {
    id: raw.id ?? "",
    threadId: raw.threadId ?? "",
    from: header(raw, "From"),
    subject: header(raw, "Subject"),
    snippet: raw.snippet ?? "",
    date: header(raw, "Date"),
  };
}

/** Decode a base64url string (RFC 4648 §5) — the inverse of {@link base64url}. */
function base64urlDecode(data: string): string {
  return Buffer.from(
    data.replace(/-/g, "+").replace(/_/g, "/"),
    "base64",
  ).toString("utf8");
}

/** Depth-first search for the first part of a given MIME type carrying data. */
function findPartData(
  part: RawPart | undefined,
  mimeType: string,
): string | undefined {
  if (!part) return undefined;
  if (part.mimeType === mimeType && part.body?.data) return part.body.data;
  for (const child of part.parts ?? []) {
    const found = findPartData(child, mimeType);
    if (found) return found;
  }
  return undefined;
}

/**
 * Decode the plaintext body of a full message: prefer `text/plain`, fall back
 * to `text/html`, then the top-level body, then empty.
 */
export function decodeBody(payload?: RawGmailMessage["payload"]): string {
  if (!payload) return "";
  const data =
    findPartData(payload, "text/plain") ??
    findPartData(payload, "text/html") ??
    payload.body?.data;
  return data ? base64urlDecode(data) : "";
}

/** Flatten a raw full Gmail message, including `To` and the decoded body. */
export function toGmailFullMessage(raw: RawGmailMessage): GmailFullMessage {
  return {
    ...toGmailMessage(raw),
    to: header(raw, "To"),
    body: decodeBody(raw.payload),
  };
}

/** Encode a string as base64url (RFC 4648 §5) for the Gmail `raw` field. */
function base64url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Build a minimal RFC822 message and base64url-encode it for the `raw` field.
 * `extraHeaders` (e.g. `In-Reply-To`, `References`) are emitted before the
 * content headers; empty values are skipped.
 */
export function buildRawMessage(
  to: string,
  subject: string,
  body: string,
  extraHeaders: Record<string, string> = {},
): string {
  const lines = [`To: ${to}`, `Subject: ${subject}`];
  for (const [name, value] of Object.entries(extraHeaders)) {
    if (value) lines.push(`${name}: ${value}`);
  }
  lines.push(
    "Content-Type: text/plain; charset=UTF-8",
    "MIME-Version: 1.0",
    "",
    body,
  );
  return base64url(lines.join("\r\n"));
}

/**
 * Threading headers for a reply to `orig`, per RFC 2822.
 *
 * Gmail only threads a message when the Subject matches the thread's, so the
 * `Re:` prefix is added once and never stacked: a reply to "Re: Sponsorship"
 * stays "Re: Sponsorship" rather than becoming "Re: Re: Sponsorship".
 */
export function replyHeaders(orig: RawGmailMessage): {
  to: string;
  subject: string;
  headers: Record<string, string>;
} {
  const subject = header(orig, "Subject");
  const messageIdHeader = header(orig, "Message-ID");
  const references = [header(orig, "References"), messageIdHeader]
    .filter(Boolean)
    .join(" ");
  return {
    to: header(orig, "From"),
    subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`,
    headers: { "In-Reply-To": messageIdHeader, References: references },
  };
}

/**
 * Default Gmail port backed by the REST API
 * (`https://gmail.googleapis.com/gmail/v1/users/me`).
 *
 * Auth uses a pre-issued OAuth access token read lazily on first call (never at
 * import) per ADR-0007 — OAuth token acquisition is out of scope for the POC.
 * A non-2xx response throws a clear error so the durable task retry fires
 * (ADR-0005); vendor-side retries do not exist for raw `fetch`.
 */
export function gmailFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): GmailPort {
  const env = opts.env ?? process.env;

  /**
   * Access token for the gmail.* tasks.
   *
   * GOOGLE_ACCESS_TOKEN still takes precedence, so an existing deployment is
   * unaffected. Otherwise a token is minted from
   * GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET/GOOGLE_REFRESH_TOKEN and cached until
   * shortly before it expires - a pre-issued token lasts about an hour, which
   * does not survive a scheduled workflow.
   */
  const token = googleAccessToken({ env, fetchImpl: opts.fetchImpl });

  const { call } = createHttpClient({
    baseUrl: "https://gmail.googleapis.com/gmail/v1/users/me",
    auth: async () => ({ authorization: `Bearer ${await token()}` }),
    label: "Gmail API",
    fetchImpl: opts.fetchImpl,
  });

  /**
   * The account's own address, cached for the port's lifetime.
   *
   * Needed to tell an inbound message from one we sent: drafting a reply to our
   * own last message would address the draft to ourselves.
   */
  let selfAddress: string | null = null;
  const self = async (): Promise<string> => {
    if (selfAddress !== null) return selfAddress;
    const profile = await call(`/profile`);
    selfAddress = String(profile?.emailAddress ?? "").toLowerCase();
    return selfAddress;
  };

  return {
    async search(query, limit) {
      const params = new URLSearchParams({
        q: query,
        maxResults: String(limit),
      });
      const list = await call(`/messages?${params.toString()}`);
      const stubs: Array<{ id?: string }> = Array.isArray(list?.messages)
        ? list.messages
        : [];
      const ids = stubs
        .map((m) => m.id)
        .filter((id): id is string => Boolean(id))
        .slice(0, limit);
      const messages: GmailMessage[] = [];
      for (const id of ids) {
        messages.push(await this.getMessage(id));
      }
      return messages;
    },

    async getMessage(id) {
      const params = new URLSearchParams({ format: "metadata" });
      for (const h of ["From", "Subject", "Date"]) {
        params.append("metadataHeaders", h);
      }
      const data = await call(`/messages/${id}?${params.toString()}`);
      return toGmailMessage(data);
    },

    async getFullMessage(id) {
      const data = await call(`/messages/${id}?format=full`);
      return toGmailFullMessage(data);
    },

    async getThread(id) {
      const data = await call(`/threads/${id}`);
      const raw: RawGmailMessage[] = Array.isArray(data?.messages)
        ? data.messages
        : [];
      return {
        id: data?.id ?? id,
        messages: raw.map((m) => toGmailMessage(m)),
      };
    },

    async createDraft(to, subject, body) {
      const data = await call(`/drafts`, {
        method: "POST",
        body: { message: { raw: buildRawMessage(to, subject, body) } },
      });
      return { id: data?.id ?? "" };
    },

    async send(to, subject, body) {
      const data = await call(`/messages/send`, {
        method: "POST",
        body: { raw: buildRawMessage(to, subject, body) },
      });
      return { id: data?.id ?? "" };
    },

    async reply(messageId, body) {
      // Fetch the original's threading headers so the reply lands in-thread.
      const params = new URLSearchParams({ format: "metadata" });
      for (const h of ["From", "Subject", "Message-ID", "References"]) {
        params.append("metadataHeaders", h);
      }
      const orig: RawGmailMessage = await call(
        `/messages/${messageId}?${params.toString()}`,
      );
      const { to, subject, headers } = replyHeaders(orig);
      const raw = buildRawMessage(to, subject, body, headers);
      const data = await call(`/messages/send`, {
        method: "POST",
        body: { raw, threadId: orig.threadId },
      });
      return {
        id: data?.id ?? "",
        threadId: data?.threadId ?? orig.threadId ?? "",
      };
    },

    async forward(messageId, to, note) {
      const full = await this.getFullMessage(messageId);
      const forwarded = [
        ...(note ? [note, ""] : []),
        "---------- Forwarded message ----------",
        `From: ${full.from}`,
        `Date: ${full.date}`,
        `Subject: ${full.subject}`,
        `To: ${full.to}`,
        "",
        full.body,
      ].join("\n");
      const data = await call(`/messages/send`, {
        method: "POST",
        body: {
          raw: buildRawMessage(
            to,
            /^fwd:/i.test(full.subject) ? full.subject : `Fwd: ${full.subject}`,
            forwarded,
          ),
        },
      });
      return { id: data?.id ?? "", threadId: data?.threadId ?? "" };
    },

    async modifyLabels(id, add, remove) {
      await call(`/messages/${id}/modify`, {
        method: "POST",
        body: { addLabelIds: add, removeLabelIds: remove },
      });
    },

    async modifyThreadLabels(threadId, add, remove) {
      await call(`/threads/${threadId}/modify`, {
        method: "POST",
        body: { addLabelIds: add, removeLabelIds: remove },
      });
    },

    async listLabels() {
      const data = await call(`/labels`);
      const raw: { id?: string; name?: string }[] = Array.isArray(data?.labels)
        ? data.labels
        : [];
      return raw.map((l) => ({ id: l.id ?? "", name: l.name ?? "" }));
    },

    async createDraftInThread(threadId, body, messageId, from) {
      // Resolve which message the reply answers, and read its headers.
      let orig: RawGmailMessage;
      if (messageId) {
        const params = new URLSearchParams({ format: "metadata" });
        for (const h of ["From", "Subject", "Message-ID", "References"]) {
          params.append("metadataHeaders", h);
        }
        orig = await call(`/messages/${messageId}?${params.toString()}`);
      } else {
        const thread = await call(`/threads/${threadId}`);
        const msgs: RawGmailMessage[] = Array.isArray(thread?.messages)
          ? thread.messages
          : [];
        if (msgs.length === 0) {
          throw new Error(`Gmail API: thread ${threadId} has no messages.`);
        }
        const me = await self();
        // Newest first, preferring a message we did not send. Falling back to
        // the newest keeps a thread of only our own messages workable.
        orig =
          [...msgs]
            .reverse()
            .find(
              (m) => me === "" || !header(m, "From").toLowerCase().includes(me),
            ) ?? msgs[msgs.length - 1]!;
      }

      const { to, subject, headers } = replyHeaders(orig);
      // From goes in the raw MIME: Gmail honors it when the address is a
      // verified send-as on the mailbox, and falls back to the default when the
      // header is absent.
      const raw = buildRawMessage(to, subject, body, {
        ...headers,
        ...(from ? { From: from } : {}),
      });
      const data = await call(`/drafts`, {
        method: "POST",
        body: { message: { threadId, raw } },
      });
      return {
        id: data?.id ?? "",
        threadId: data?.message?.threadId ?? threadId,
        messageId: data?.message?.id,
      };
    },

    async createLabel(name) {
      const data = await call(`/labels`, {
        method: "POST",
        body: { name },
      });
      return { id: data?.id ?? "", name: data?.name ?? name };
    },

    async archive(id) {
      await call(`/messages/${id}/modify`, {
        method: "POST",
        body: { removeLabelIds: ["INBOX"] },
      });
      return { id };
    },

    async trash(id) {
      const data = await call(`/messages/${id}/trash`, { method: "POST" });
      return { id: data?.id ?? id };
    },

    async findReply({ threadId, query, afterEpoch }) {
      const parts: string[] = [];
      if (query) parts.push(query);
      if (afterEpoch) parts.push(`after:${Math.floor(afterEpoch / 1000)}`);
      const q = parts.join(" ").trim() || "newer_than:1d";
      const params = new URLSearchParams({ q, maxResults: "10" });
      const list = await call(`/messages?${params.toString()}`);
      const stubs: Array<{ id?: string }> = Array.isArray(list?.messages)
        ? list.messages
        : [];
      // Gmail returns newest first; take the first match in (optional) thread.
      for (const stub of stubs) {
        if (!stub.id) continue;
        const msg = await this.getMessage(stub.id);
        if (threadId && msg.threadId !== threadId) continue;
        return msg;
      }
      return null;
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GmailDeps = { gmail: gmailFetchPort() };
