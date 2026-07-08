import type { Conversation, CreateTicketInput } from "./types.js";

/** The slice of Intercom the tasks need. Impls depend on this port; tests fake it. */
export interface IntercomPort {
  getConversation(id: string): Promise<Conversation>;
  reply(
    conversationId: string,
    body: string,
    type: "comment" | "note",
  ): Promise<{ id: string }>;
  tagContact(contactId: string, tag: string): Promise<void>;
  createTicket(input: CreateTicketInput): Promise<{ id: string }>;
}

export interface IntercomDeps {
  intercom: IntercomPort;
}

/** Minimal fetch shape the default port uses (keeps the port unit-testable). */
export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

const BASE_URL = "https://api.intercom.io";

/** Shape of a raw Intercom conversation part (only the fields we read). */
interface RawPart {
  id?: string;
  body?: string | null;
  author?: { type?: string; name?: string | null; id?: string } | null;
}

/** Label a raw author for the flattened DTO. */
function authorLabel(author: RawPart["author"]): string {
  if (!author) return "unknown";
  return author.name || author.type || author.id || "unknown";
}

/**
 * Default Intercom port backed by the REST API (`INTERCOM_ACCESS_TOKEN`).
 *
 * The token is read lazily on first call (never at import), so pulling in the
 * package does not require the secret until a task actually runs. When the token
 * is unset the port throws a clear error on first use (fail-close per ADR-0007).
 * A non-2xx response also throws, so the durable retry fires (ADR-0005).
 */
export function fetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): IntercomPort {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.INTERCOM_ACCESS_TOKEN;
    if (!t) {
      throw new Error(
        "INTERCOM_ACCESS_TOKEN is required for the intercom.* tasks.",
      );
    }
    return t;
  };

  const call = async (
    method: string,
    path: string,
    body?: Record<string, unknown>,
  ): Promise<any> => {
    const res = await doFetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token()}`,
        accept: "application/json",
        "content-type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `Intercom ${method} ${path} failed: ${res.status} ${detail}`.trim(),
      );
    }
    return res.json();
  };

  return {
    async getConversation(id) {
      const data = await call("GET", `/conversations/${id}`);
      const rawParts: RawPart[] = data?.conversation_parts?.conversation_parts ?? [];
      const contacts: Array<{ id?: string }> = data?.contacts?.contacts ?? [];
      const parts = rawParts
        .filter((p) => p && (p.body ?? "") !== "")
        .map((p) => ({ author: authorLabel(p.author), body: p.body ?? "" }));
      return {
        id: String(data?.id ?? id),
        state: data?.state ?? "unknown",
        contactId: contacts[0]?.id ?? null,
        parts,
      };
    },
    async reply(conversationId, body, type) {
      const data = await call(
        "POST",
        `/conversations/${conversationId}/reply`,
        {
          message_type: type,
          type: "admin",
          body,
        },
      );
      const rawParts: RawPart[] = data?.conversation_parts?.conversation_parts ?? [];
      const last = rawParts[rawParts.length - 1];
      return { id: String(last?.id ?? data?.id ?? "") };
    },
    async tagContact(contactId, tag) {
      await call("POST", `/contacts/${contactId}/tags`, { id: tag });
    },
    async createTicket(input) {
      const data = await call("POST", "/tickets", {
        ticket_attributes: {
          _default_title_: input.title,
          _default_description_: input.description,
        },
        ...(input.contactId
          ? { contacts: [{ id: input.contactId }] }
          : {}),
      });
      return { id: String(data?.id ?? "") };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: IntercomDeps = {
  intercom: fetchPort(),
};
