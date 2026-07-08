import type { SentryIssue } from "./types.js";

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
}

export interface SentryDeps {
  sentry: SentryPort;
}

/** Minimal fetch shape the Sentry port uses (JSON responses). */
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
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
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

  const call = async (
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<any> => {
    const res = await doFetch(`${baseUrl()}${path}`, {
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
      throw new Error(`Sentry API ${path} failed: ${res.status} ${detail}`.trim());
    }
    return res.json();
  };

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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: SentryDeps = { sentry: sentryFetchPort() };
