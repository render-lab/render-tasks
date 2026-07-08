import type { GmailMessage } from "./types.js";

/**
 * The slice of Gmail the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation is `fetch`-backed. Every
 * method returns a JSON-serializable DTO — never a raw Gmail API response.
 */
export interface GmailPort {
  search(query: string, limit: number): Promise<GmailMessage[]>;
  getMessage(id: string): Promise<GmailMessage>;
  createDraft(
    to: string,
    subject: string,
    body: string,
  ): Promise<{ id: string }>;
  send(to: string, subject: string, body: string): Promise<{ id: string }>;
  modifyLabels(id: string, add: string[], remove: string[]): Promise<void>;
}

export interface GmailDeps {
  gmail: GmailPort;
}

/** Minimal fetch shape the Gmail port uses (JSON responses). */
export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

/** A raw Gmail message as returned by users.messages.get. */
interface RawGmailMessage {
  id?: string;
  threadId?: string;
  snippet?: string;
  payload?: { headers?: Array<{ name?: string; value?: string }> };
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

/** Encode a string as base64url (RFC 4648 §5) for the Gmail `raw` field. */
function base64url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** Build a minimal RFC822 message and base64url-encode it for the `raw` field. */
export function buildRawMessage(
  to: string,
  subject: string,
  body: string,
): string {
  const mime = [
    `To: ${to}`,
    `Subject: ${subject}`,
    "Content-Type: text/plain; charset=UTF-8",
    "MIME-Version: 1.0",
    "",
    body,
  ].join("\r\n");
  return base64url(mime);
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
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.GOOGLE_ACCESS_TOKEN;
    if (!t) {
      throw new Error(
        "GOOGLE_ACCESS_TOKEN is required for the gmail.* tasks " +
          "(gmail.search, gmail.draft, gmail.label, gmail.send).",
      );
    }
    return t;
  };

  const baseUrl = "https://gmail.googleapis.com/gmail/v1/users/me";

  const call = async (
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<any> => {
    const res = await doFetch(`${baseUrl}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        authorization: `Bearer ${token()}`,
        "content-type": "application/json",
      },
      ...(init?.body !== undefined
        ? { body: JSON.stringify(init.body) }
        : {}),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Gmail API ${path} failed: ${res.status} ${detail}`.trim());
    }
    return res.json();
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

    async modifyLabels(id, add, remove) {
      await call(`/messages/${id}/modify`, {
        method: "POST",
        body: { addLabelIds: add, removeLabelIds: remove },
      });
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GmailDeps = { gmail: gmailFetchPort() };
