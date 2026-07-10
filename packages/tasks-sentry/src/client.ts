import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  CommentResult,
  SentryEvent,
  SentryIssue,
  SentryProject,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of Sentry the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation is `fetch`-backed. Every
 * method returns a JSON-serializable DTO — never a raw Sentry API response.
 */
export interface SentryPort {
  listIssues(
    project: string,
    query?: string,
    limit?: number,
  ): Promise<SentryIssue[]>;
  getIssue(issueId: string): Promise<SentryIssue>;
  updateIssue(
    issueId: string,
    patch: { status?: string; assignedTo?: string },
  ): Promise<SentryIssue>;
  getLatestEvent(issueId: string): Promise<SentryEvent>;
  listEvents(issueId: string, limit?: number): Promise<SentryEvent[]>;
  addComment(issueId: string, text: string): Promise<CommentResult>;
  listProjects(): Promise<SentryProject[]>;
}

export interface SentryDeps {
  sentry: SentryPort;
}

/** Shape of a raw Sentry issue as returned by the REST API. */
interface RawSentryIssue {
  id?: string;
  shortId?: string;
  title?: string;
  culprit?: string;
  level?: string;
  count?: string | number;
  permalink?: string;
  firstSeen?: string;
  lastSeen?: string;
  status?: string;
}

/** Flatten a raw Sentry issue into our JSON-serializable DTO. */
export function toSentryIssue(raw: RawSentryIssue): SentryIssue {
  return {
    id: raw.id ?? "",
    shortId: raw.shortId ?? "",
    title: raw.title ?? "",
    culprit: raw.culprit ?? "",
    level: raw.level ?? "",
    count: typeof raw.count === "string" ? Number(raw.count) : (raw.count ?? 0),
    permalink: raw.permalink ?? "",
    firstSeen: raw.firstSeen ?? "",
    lastSeen: raw.lastSeen ?? "",
    status: raw.status ?? "",
  };
}

/** A stack frame within a raw Sentry event's exception entry. */
interface RawSentryFrame {
  filename?: string;
  module?: string;
  function?: string;
  lineNo?: number;
}

/** Shape of a raw Sentry event as returned by the REST API. */
interface RawSentryEvent {
  id?: string;
  eventID?: string;
  message?: string;
  title?: string;
  dateCreated?: string;
  culprit?: string;
  tags?: Array<{ key?: string; value?: string }>;
  entries?: Array<{
    type?: string;
    data?: {
      values?: Array<{ stacktrace?: { frames?: RawSentryFrame[] } }>;
    };
  }>;
}

/** Flatten a raw Sentry event into our JSON-serializable DTO. */
export function toSentryEvent(raw: RawSentryEvent): SentryEvent {
  const tags: Record<string, string> = {};
  for (const t of raw.tags ?? []) {
    if (t.key) tags[t.key] = t.value ?? "";
  }

  const frames: string[] = [];
  for (const entry of raw.entries ?? []) {
    if (entry.type !== "exception") continue;
    for (const val of entry.data?.values ?? []) {
      for (const f of val.stacktrace?.frames ?? []) {
        const loc = f.filename ?? f.module ?? "?";
        const line = f.lineNo !== undefined ? `:${f.lineNo}` : "";
        frames.push(`${loc}${line} in ${f.function ?? "?"}`);
      }
    }
  }

  return {
    id: raw.id ?? "",
    eventId: raw.eventID ?? "",
    message: raw.message ?? "",
    title: raw.title ?? "",
    dateCreated: raw.dateCreated ?? "",
    culprit: raw.culprit ?? "",
    stacktrace: frames.join("\n"),
    tags,
  };
}

/** Shape of a raw Sentry project as returned by the REST API. */
interface RawSentryProject {
  id?: string;
  slug?: string;
  name?: string;
}

/** Flatten a raw Sentry project into our JSON-serializable DTO. */
export function toSentryProject(raw: RawSentryProject): SentryProject {
  return {
    id: raw.id ?? "",
    slug: raw.slug ?? "",
    name: raw.name ?? "",
  };
}

/**
 * Default Sentry port backed by the REST API (`https://<host>/api/0`).
 *
 * The auth token is read lazily on first call (never at import) per ADR-0007,
 * so importing the package does not require `SENTRY_AUTH_TOKEN`. A non-2xx
 * response throws a clear error so the durable task retry fires (ADR-0005);
 * vendor-side retries do not exist for raw `fetch`.
 */
export function sentryFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): SentryPort {
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.SENTRY_AUTH_TOKEN;
    if (!t) {
      throw new Error(
        "SENTRY_AUTH_TOKEN is required for the sentry.* tasks " +
          "(sentry.listNewErrors, getIssue, resolveIssue, assignIssue).",
      );
    }
    return t;
  };

  const org = (): string => {
    const o = env.SENTRY_ORG;
    if (!o) {
      throw new Error(
        "SENTRY_ORG is required to list issues (sentry.listNewErrors).",
      );
    }
    return o;
  };

  const baseUrl = (): string => {
    const host = env.SENTRY_HOST || "sentry.io";
    return `https://${host}/api/0`;
  };

  const { call } = createHttpClient({
    baseUrl,
    auth: () => ({ authorization: `Bearer ${token()}` }),
    label: "Sentry API",
    fetchImpl: opts.fetchImpl,
  });

  return {
    async listIssues(project, query, limit) {
      const params = new URLSearchParams();
      if (query !== undefined) params.set("query", query);
      if (limit !== undefined) params.set("limit", String(limit));
      const qs = params.toString();
      const data = await call(
        `/projects/${org()}/${project}/issues/${qs ? `?${qs}` : ""}`,
      );
      const rows: RawSentryIssue[] = Array.isArray(data) ? data : [];
      return rows.map(toSentryIssue);
    },

    async getIssue(issueId) {
      const data = await call(`/issues/${issueId}/`);
      return toSentryIssue(data);
    },

    async updateIssue(issueId, patch) {
      const data = await call(`/issues/${issueId}/`, {
        method: "PUT",
        body: patch,
      });
      return toSentryIssue(data);
    },

    async getLatestEvent(issueId) {
      const data = await call(`/issues/${issueId}/events/latest/`);
      return toSentryEvent(data);
    },

    async listEvents(issueId, limit) {
      const params = new URLSearchParams();
      if (limit !== undefined) params.set("limit", String(limit));
      const qs = params.toString();
      const data = await call(
        `/issues/${issueId}/events/${qs ? `?${qs}` : ""}`,
      );
      const rows: RawSentryEvent[] = Array.isArray(data) ? data : [];
      return rows.map(toSentryEvent);
    },

    async addComment(issueId, text) {
      const data = await call(`/issues/${issueId}/comments/`, {
        method: "POST",
        body: { text },
      });
      return { id: String((data as { id?: unknown })?.id ?? "") };
    },

    async listProjects() {
      const data = await call(`/organizations/${org()}/projects/`);
      const rows: RawSentryProject[] = Array.isArray(data) ? data : [];
      return rows.map(toSentryProject);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: SentryDeps = { sentry: sentryFetchPort() };
