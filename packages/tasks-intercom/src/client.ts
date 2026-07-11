import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  Contact,
  Conversation,
  CreateTicketInput,
  SearchConversationsInput,
  UpdateContactInput,
} from "./types.js";

export type { FetchLike };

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
  searchConversations(query: SearchConversationsInput): Promise<Conversation[]>;
  assignConversation(
    conversationId: string,
    adminId: string,
    assigneeId: string,
  ): Promise<Conversation>;
  closeConversation(
    conversationId: string,
    adminId: string,
  ): Promise<Conversation>;
  getContact(id: string): Promise<Contact>;
  updateContact(input: UpdateContactInput): Promise<Contact>;
  addNote(
    conversationId: string,
    adminId: string,
    body: string,
  ): Promise<{ id: string }>;
}

export interface IntercomDeps {
  intercom: IntercomPort;
}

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

/** Flatten a raw Intercom conversation payload into the JSON DTO. */
function mapConversation(data: any, fallbackId = ""): Conversation {
  const rawParts: RawPart[] = data?.conversation_parts?.conversation_parts ?? [];
  const contacts: Array<{ id?: string }> = data?.contacts?.contacts ?? [];
  const parts = rawParts
    .filter((p) => p && (p.body ?? "") !== "")
    .map((p) => ({ author: authorLabel(p.author), body: p.body ?? "" }));
  return {
    id: String(data?.id ?? fallbackId),
    state: data?.state ?? "unknown",
    contactId: contacts[0]?.id ?? null,
    parts,
  };
}

/** Map a raw Intercom contact payload into the JSON DTO. */
function mapContact(data: any, fallbackId = ""): Contact {
  return {
    id: String(data?.id ?? fallbackId),
    email: data?.email ?? null,
    name: data?.name ?? null,
    role: data?.role ?? "unknown",
  };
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

  const { call } = createHttpClient({
    baseUrl: BASE_URL,
    auth: () => ({
      authorization: `Bearer ${token()}`,
      accept: "application/json",
    }),
    label: "Intercom API",
    fetchImpl: opts.fetchImpl,
  });

  return {
    async getConversation(id) {
      const data = await call(`/conversations/${id}`);
      return mapConversation(data, id);
    },
    async reply(conversationId, body, type) {
      const data = await call(
        `/conversations/${conversationId}/reply`,
        {
          method: "POST",
          body: {
            message_type: type,
            type: "admin",
            body,
          },
        },
      );
      const rawParts: RawPart[] = data?.conversation_parts?.conversation_parts ?? [];
      const last = rawParts[rawParts.length - 1];
      return { id: String(last?.id ?? data?.id ?? "") };
    },
    async tagContact(contactId, tag) {
      await call(`/contacts/${contactId}/tags`, {
        method: "POST",
        body: { id: tag },
      });
    },
    async createTicket(input) {
      const data = await call("/tickets", {
        method: "POST",
        body: {
          ticket_attributes: {
            _default_title_: input.title,
            _default_description_: input.description,
          },
          ...(input.contactId
            ? { contacts: [{ id: input.contactId }] }
            : {}),
        },
      });
      return { id: String(data?.id ?? "") };
    },
    async searchConversations(query) {
      const data = await call("/conversations/search", {
        method: "POST",
        body: {
          query: {
            field: query.field,
            operator: query.operator,
            value: query.value,
          },
        },
      });
      const conversations: any[] = data?.conversations ?? [];
      return conversations.map((c) => mapConversation(c));
    },
    async assignConversation(conversationId, adminId, assigneeId) {
      const data = await call(`/conversations/${conversationId}/parts`, {
        method: "POST",
        body: {
          message_type: "assignment",
          type: "admin",
          admin_id: adminId,
          assignee_id: assigneeId,
        },
      });
      return mapConversation(data, conversationId);
    },
    async closeConversation(conversationId, adminId) {
      const data = await call(`/conversations/${conversationId}/parts`, {
        method: "POST",
        body: {
          message_type: "close",
          type: "admin",
          admin_id: adminId,
        },
      });
      return mapConversation(data, conversationId);
    },
    async getContact(id) {
      const data = await call(`/contacts/${id}`);
      return mapContact(data, id);
    },
    async updateContact(input) {
      const body: Record<string, unknown> = {};
      if (input.email !== undefined) body.email = input.email;
      if (input.name !== undefined) body.name = input.name;
      if (input.phone !== undefined) body.phone = input.phone;
      if (input.role !== undefined) body.role = input.role;
      if (input.customAttributes !== undefined) {
        body.custom_attributes = input.customAttributes;
      }
      const data = await call(`/contacts/${input.contactId}`, {
        method: "PUT",
        body,
      });
      return mapContact(data, input.contactId);
    },
    async addNote(conversationId, adminId, body) {
      const data = await call(`/conversations/${conversationId}/parts`, {
        method: "POST",
        body: {
          message_type: "note",
          type: "admin",
          admin_id: adminId,
          body,
        },
      });
      const rawParts: RawPart[] = data?.conversation_parts?.conversation_parts ?? [];
      const last = rawParts[rawParts.length - 1];
      return { id: String(last?.id ?? data?.id ?? "") };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: IntercomDeps = {
  intercom: fetchPort(),
};
