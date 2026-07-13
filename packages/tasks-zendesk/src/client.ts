import { throwIfNotOk, type FetchLike } from "@render-lab/tasks-core";
import type {
  CommentPage,
  CreateTicketInput,
  IncrementalExportTicketsInput,
  IncrementalTicketPage,
  Json,
  ListTicketCommentsInput,
  ReplyToTicketInput,
  SearchTicketsInput,
  StartBulkUpdateInput,
  TicketPage,
  TicketPatch,
  UpdateTicketInput,
  ZendeskComment,
  ZendeskJob,
  ZendeskJobRef,
  ZendeskTicket,
} from "./types.js";

export type { FetchLike };

/**
 * Thrown when a safe update loses the optimistic-concurrency race (HTTP 409).
 * Surfaced to the caller instead of being masked as a transient failure so the
 * caller can re-fetch the current ticket and decide whether to replay. Not a
 * retryable error — the `updated_stamp` is stale and a blind retry would keep
 * conflicting.
 */
export class ZendeskUpdateConflictError extends Error {
  readonly ticketId: number;
  constructor(ticketId: number) {
    super(
      `Zendesk ticket ${ticketId} update conflicted (HTTP 409): the ticket changed since ` +
        `the supplied updatedAt. Re-fetch the ticket and decide whether to replay the update.`,
    );
    this.name = "ZendeskUpdateConflictError";
    this.ticketId = ticketId;
  }
}

/**
 * The slice of the Zendesk Support API v2 the tasks need. Impls depend on this
 * port so they can be unit-tested with a fake; the default implementation calls
 * Zendesk directly over `fetch` (ADR-0005 — direct HTTP keeps pagination and
 * async job stages observable). Every method returns a JSON-serializable DTO,
 * never a raw Zendesk response.
 *
 * `verifyWebhook` and `awaitJob` are not port methods: verification is a pure
 * function over `ZendeskDeps.webhookSecret`/`now`, and awaiting composes
 * `getJobStatus` under a fixed-interval durable retry.
 */
export interface ZendeskPort {
  getTicket(ticketId: number): Promise<ZendeskTicket>;
  searchTickets(input: SearchTicketsInput): Promise<TicketPage>;
  createTicket(input: CreateTicketInput): Promise<ZendeskTicket>;
  updateTicket(input: UpdateTicketInput): Promise<ZendeskTicket>;
  replyToTicket(input: ReplyToTicketInput): Promise<ZendeskTicket>;
  listTicketComments(input: ListTicketCommentsInput): Promise<CommentPage>;
  startBulkUpdate(input: StartBulkUpdateInput): Promise<ZendeskJobRef>;
  getJobStatus(jobId: string): Promise<ZendeskJob>;
  incrementalExportTickets(
    input: IncrementalExportTicketsInput,
  ): Promise<IncrementalTicketPage>;
}

export interface ZendeskDeps {
  zendesk: ZendeskPort;
  webhookSecret: () => string;
  now: () => Date;
}

export interface ZendeskHttpPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/** Hard ceiling on a returned page's serialized size, well under the 4 MB task limit. */
const MAX_PAGE_BYTES = 3_500_000;

/** Zendesk cursor pages cap at 100 records; reject anything outside 1–100. */
function normalizePageSize(pageSize: number | undefined, label: string): number {
  const size = pageSize ?? 100;
  if (!Number.isInteger(size) || size < 1 || size > 100) {
    throw new Error(`${label} pageSize must be an integer between 1 and 100, received ${size}.`);
  }
  return size;
}

/** Reject a page whose serialized DTO would blow the workflow payload budget. */
function assertPageWithinBudget(value: unknown, label: string): void {
  const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
  if (bytes > MAX_PAGE_BYTES) {
    throw new Error(
      `Zendesk ${label} page is ${bytes} bytes, exceeding the ${MAX_PAGE_BYTES}-byte limit. ` +
        `Lower pageSize.`,
    );
  }
}

/** Map the caller's optimistic patch into Zendesk's snake_case ticket fields. */
function patchToTicketFields(patch: TicketPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (patch.status !== undefined) out.status = patch.status;
  if (patch.priority !== undefined) out.priority = patch.priority;
  if (patch.assigneeId !== undefined) out.assignee_id = patch.assigneeId;
  if (patch.tags !== undefined) out.tags = patch.tags;
  if (patch.customFields !== undefined) {
    out.custom_fields = patch.customFields.map((f) => ({ id: f.id, value: f.value }));
  }
  return out;
}

function assertNonEmptyPatch(fields: Record<string, unknown>, ticketId: number): void {
  if (Object.keys(fields).length === 0) {
    throw new Error(`Zendesk update for ticket ${ticketId} has an empty patch; nothing to change.`);
  }
}

function requireUpdatedAt(updatedAt: string, ticketId: number): void {
  if (typeof updatedAt !== "string" || updatedAt.length === 0) {
    throw new Error(
      `Zendesk update for ticket ${ticketId} requires updatedAt for safe (optimistic) updates.`,
    );
  }
}

function mapTicket(raw: any): ZendeskTicket {
  return {
    id: raw?.id,
    subject: raw?.subject ?? "",
    description: raw?.description ?? "",
    status: raw?.status,
    priority: raw?.priority ?? null,
    requesterId: raw?.requester_id ?? null,
    assigneeId: raw?.assignee_id ?? null,
    organizationId: raw?.organization_id ?? null,
    tags: Array.isArray(raw?.tags) ? raw.tags : [],
    createdAt: raw?.created_at ?? "",
    updatedAt: raw?.updated_at ?? "",
    customFields: Array.isArray(raw?.custom_fields)
      ? raw.custom_fields.map((f: any) => ({ id: f?.id, value: (f?.value ?? null) as Json }))
      : [],
  };
}

function mapComment(raw: any): ZendeskComment {
  return {
    id: raw?.id,
    authorId: raw?.author_id,
    body: raw?.body ?? "",
    public: raw?.public ?? true,
    createdAt: raw?.created_at ?? "",
  };
}

function mapJobRef(raw: any): ZendeskJobRef {
  return { id: String(raw?.id ?? ""), status: raw?.status };
}

function mapJob(raw: any): ZendeskJob {
  return {
    id: String(raw?.id ?? ""),
    status: raw?.status,
    total: typeof raw?.total === "number" ? raw.total : 0,
    progress: typeof raw?.progress === "number" ? raw.progress : 0,
    results: Array.isArray(raw?.results) ? (raw.results as Json[]) : [],
    message: raw?.message ?? null,
  };
}

/**
 * Default Zendesk port backed by direct `fetch` against the Support API v2
 * (`https://<subdomain>.zendesk.com/api/v2`).
 *
 * Credentials are read lazily inside the auth callback (never at import), so
 * constructing the port never throws — only the first call does (ADR-0007).
 * OAuth bearer auth is preferred; API-token Basic auth is the fallback used
 * only when `ZENDESK_OAUTH_TOKEN` is absent. A non-2xx response throws so the
 * durable task retry fires (ADR-0005); a 409 becomes a
 * {@link ZendeskUpdateConflictError} the caller must resolve. Search, comment,
 * and incremental-export cursors are opaque tokens Zendesk hands back — this
 * port never reconstructs them, only forwards them.
 */
export function zendeskFetchPort(options: ZendeskHttpPortOptions = {}): ZendeskPort {
  const env = options.env ?? process.env;
  const doFetch = options.fetchImpl ?? (fetch as unknown as FetchLike);

  const subdomain = (): string => {
    const value = env.ZENDESK_SUBDOMAIN;
    if (!value) {
      throw new Error("ZENDESK_SUBDOMAIN is required for the zendesk.* tasks.");
    }
    return value;
  };
  const baseUrl = (): string => `https://${subdomain()}.zendesk.com/api/v2`;

  const authHeaders = (): Record<string, string> => {
    const oauth = env.ZENDESK_OAUTH_TOKEN;
    if (oauth) {
      return { authorization: `Bearer ${oauth}` };
    }
    const email = env.ZENDESK_EMAIL;
    const apiToken = env.ZENDESK_API_TOKEN;
    if (email && apiToken) {
      const basic = Buffer.from(`${email}/token:${apiToken}`, "utf8").toString("base64");
      return { authorization: `Basic ${basic}` };
    }
    throw new Error(
      "ZENDESK_OAUTH_TOKEN (or both ZENDESK_EMAIL and ZENDESK_API_TOKEN) is required for the " +
        "zendesk.* tasks.",
    );
  };

  async function request(
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<any> {
    const res = await doFetch(`${baseUrl()}${path}`, {
      method: init?.method ?? "GET",
      headers: { "content-type": "application/json", ...authHeaders() },
      ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    await throwIfNotOk(res, `Zendesk API ${path}`);
    return res.json();
  }

  /**
   * PUT a ticket update, surfacing a 409 as a {@link ZendeskUpdateConflictError}
   * instead of letting the generic non-2xx throw hide the conflict as a
   * transient failure.
   */
  async function putTicket(
    path: string,
    body: unknown,
    ticketId: number,
  ): Promise<any> {
    const res = await doFetch(`${baseUrl()}${path}`, {
      method: "PUT",
      headers: { "content-type": "application/json", ...authHeaders() },
      body: JSON.stringify(body),
    });
    if (res.status === 409) {
      throw new ZendeskUpdateConflictError(ticketId);
    }
    await throwIfNotOk(res, `Zendesk API ${path}`);
    return res.json();
  }

  return {
    async getTicket(ticketId) {
      const data = await request(`/tickets/${ticketId}.json`);
      return mapTicket(data?.ticket);
    },

    async searchTickets(input) {
      const pageSize = normalizePageSize(input.pageSize, "searchTickets");
      const params = new URLSearchParams();
      params.set("query", input.query);
      params.set("page[size]", String(pageSize));
      if (input.afterCursor) params.set("page[after]", input.afterCursor);
      const data = await request(`/search.json?${params.toString()}`);
      const tickets = (Array.isArray(data?.results) ? data.results : []).map(mapTicket);
      assertPageWithinBudget(tickets, "search");
      const meta = data?.meta ?? {};
      const hasMore = Boolean(meta.has_more);
      return { tickets, nextCursor: hasMore ? (meta.after_cursor ?? null) : null, hasMore };
    },

    async createTicket(input) {
      const ticket: Record<string, unknown> = {
        subject: input.subject,
        comment: { body: input.comment.body, public: input.comment.public ?? true },
      };
      if (input.requester) {
        ticket.requester = {
          email: input.requester.email,
          ...(input.requester.name !== undefined ? { name: input.requester.name } : {}),
        };
      }
      if (input.priority !== undefined) ticket.priority = input.priority;
      if (input.tags !== undefined) ticket.tags = input.tags;
      if (input.customFields !== undefined) {
        ticket.custom_fields = input.customFields.map((f) => ({ id: f.id, value: f.value }));
      }
      const data = await request(`/tickets.json`, { method: "POST", body: { ticket } });
      return mapTicket(data?.ticket);
    },

    async updateTicket(input) {
      requireUpdatedAt(input.updatedAt, input.ticketId);
      const fields = patchToTicketFields(input.patch);
      assertNonEmptyPatch(fields, input.ticketId);
      const body = {
        ticket: { ...fields, safe_update: true, updated_stamp: input.updatedAt },
      };
      const data = await putTicket(`/tickets/${input.ticketId}.json`, body, input.ticketId);
      return mapTicket(data?.ticket);
    },

    async replyToTicket(input) {
      const comment: Record<string, unknown> = {
        body: input.body,
        public: input.public ?? true,
      };
      if (input.authorId !== undefined) comment.author_id = input.authorId;
      const data = await request(`/tickets/${input.ticketId}.json`, {
        method: "PUT",
        body: { ticket: { comment } },
      });
      return mapTicket(data?.ticket);
    },

    async listTicketComments(input) {
      const pageSize = normalizePageSize(input.pageSize, "listTicketComments");
      const params = new URLSearchParams();
      params.set("page[size]", String(pageSize));
      if (input.afterCursor) params.set("page[after]", input.afterCursor);
      const data = await request(`/tickets/${input.ticketId}/comments.json?${params.toString()}`);
      const comments = (Array.isArray(data?.comments) ? data.comments : []).map(mapComment);
      assertPageWithinBudget(comments, "comments");
      const meta = data?.meta ?? {};
      const hasMore = Boolean(meta.has_more);
      return { comments, nextCursor: hasMore ? (meta.after_cursor ?? null) : null, hasMore };
    },

    async startBulkUpdate(input) {
      if (input.tickets.length === 0) {
        throw new Error("startBulkUpdate requires at least one ticket.");
      }
      if (input.tickets.length > 100) {
        throw new Error(
          `Zendesk bulk update is limited to 100 tickets per job, received ${input.tickets.length}.`,
        );
      }
      const tickets = input.tickets.map((t) => {
        requireUpdatedAt(t.updatedAt, t.id);
        const fields = patchToTicketFields(t.patch);
        assertNonEmptyPatch(fields, t.id);
        return { id: t.id, ...fields, safe_update: true, updated_stamp: t.updatedAt };
      });
      const data = await request(`/tickets/update_many.json`, {
        method: "PUT",
        body: { tickets },
      });
      return mapJobRef(data?.job_status);
    },

    async getJobStatus(jobId) {
      const data = await request(`/job_statuses/${jobId}.json`);
      return mapJob(data?.job_status);
    },

    async incrementalExportTickets(input) {
      const params = new URLSearchParams();
      if (input.cursor !== undefined) {
        params.set("cursor", input.cursor);
      } else {
        params.set("start_time", String(input.startTime));
      }
      const data = await request(`/incremental/tickets/cursor.json?${params.toString()}`);
      const tickets = (Array.isArray(data?.tickets) ? data.tickets : []).map(mapTicket);
      assertPageWithinBudget(tickets, "incremental export");
      return {
        tickets,
        nextCursor: data?.after_cursor ?? "",
        endOfStream: Boolean(data?.end_of_stream),
      };
    },
  };
}

/**
 * Default deps used by the wrapped tasks in production. `webhookSecret` and
 * `now` are read lazily so importing the package never requires a webhook
 * secret and pulling in one task never demands another's credential (ADR-0007).
 */
export const defaultDeps: ZendeskDeps = {
  zendesk: zendeskFetchPort(),
  webhookSecret: () => {
    const secret = process.env.ZENDESK_WEBHOOK_SECRET;
    if (!secret) {
      throw new Error("ZENDESK_WEBHOOK_SECRET is required to verify Zendesk webhook signatures.");
    }
    return secret;
  },
  now: () => new Date(),
};
