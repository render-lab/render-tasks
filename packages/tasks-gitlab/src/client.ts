import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type { Issue, MergeRequest, MergeResult, Pipeline } from "./types.js";

export type { FetchLike };

/**
 * The slice of GitLab the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation is `fetch`-backed. Every
 * method returns a JSON-serializable DTO — never a raw GitLab API response.
 */
export interface GitLabPort {
  listMergeRequests(
    project: string,
    state?: string,
    limit?: number,
  ): Promise<MergeRequest[]>;
  /** Coarse pipeline state for an MR: "green" | "pending" | "failing". */
  getMrChecksState(
    project: string,
    iid: number,
  ): Promise<"green" | "pending" | "failing">;
  mergeMr(project: string, iid: number): Promise<MergeResult>;
  createIssue(
    project: string,
    fields: { title: string; description?: string; labels?: string[] },
  ): Promise<{ iid: number; webUrl: string }>;
  comment(
    project: string,
    kind: "issue" | "merge_request",
    iid: number,
    body: string,
  ): Promise<{ id: number }>;
  createMergeRequest(
    project: string,
    fields: {
      sourceBranch: string;
      targetBranch: string;
      title: string;
      description?: string;
    },
  ): Promise<MergeRequest>;
  getMergeRequest(project: string, iid: number): Promise<MergeRequest>;
  triggerPipeline(project: string, ref: string): Promise<Pipeline>;
  getPipelineStatus(project: string, id: number): Promise<Pipeline>;
  getIssue(project: string, iid: number): Promise<Issue>;
  closeIssue(project: string, iid: number): Promise<{ iid: number; state: string }>;
}

export interface GitLabDeps {
  gitlab: GitLabPort;
}

/** Shape of a raw GitLab merge request as returned by the REST API. */
interface RawMergeRequest {
  iid?: number;
  title?: string;
  state?: string;
  web_url?: string;
  source_branch?: string;
  target_branch?: string;
}

/** Flatten a raw GitLab merge request into our JSON-serializable DTO. */
export function toMergeRequest(raw: RawMergeRequest): MergeRequest {
  return {
    iid: raw.iid ?? 0,
    title: raw.title ?? "",
    state: raw.state ?? "",
    webUrl: raw.web_url ?? "",
    sourceBranch: raw.source_branch ?? "",
    targetBranch: raw.target_branch ?? "",
  };
}

/** Shape of a raw GitLab pipeline as returned by the REST API. */
interface RawPipeline {
  id?: number;
  status?: string;
  web_url?: string;
}

/** Flatten a raw GitLab pipeline into our JSON-serializable DTO. */
export function toPipeline(raw: RawPipeline): Pipeline {
  return {
    id: raw.id ?? 0,
    status: raw.status ?? "",
    webUrl: raw.web_url ?? "",
  };
}

/** Shape of a raw GitLab issue as returned by the REST API. */
interface RawIssue {
  iid?: number;
  title?: string;
  state?: string;
  web_url?: string;
}

/** Flatten a raw GitLab issue into our JSON-serializable DTO. */
export function toIssue(raw: RawIssue): Issue {
  return {
    iid: raw.iid ?? 0,
    title: raw.title ?? "",
    state: raw.state ?? "",
    webUrl: raw.web_url ?? "",
  };
}

/**
 * Map a raw GitLab pipeline status to our coarse checks state. Anything not
 * clearly successful or clearly failed is treated as "pending" so
 * `mergeWhenGreen` keeps polling rather than merging or alerting prematurely.
 */
export function toChecksState(
  status: string | null | undefined,
): "green" | "pending" | "failing" {
  switch (status) {
    case "success":
    case "manual":
      return "green";
    case "failed":
    case "canceled":
      return "failing";
    default:
      // created, waiting_for_resource, preparing, pending, running, scheduled,
      // skipped, or no pipeline at all → keep waiting.
      return "pending";
  }
}

/**
 * Default GitLab port backed by the REST API (`${GITLAB_URL}/api/v4`).
 *
 * The token is read lazily on first call (never at import) per ADR-0007, so
 * importing the package does not require `GITLAB_TOKEN`. A non-2xx response
 * throws a clear error so the durable task retry fires (ADR-0005); vendor-side
 * retries do not exist for raw `fetch`.
 */
export function gitlabFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): GitLabPort {
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.GITLAB_TOKEN;
    if (!t) {
      throw new Error(
        "GITLAB_TOKEN is required for the gitlab.* tasks " +
          "(gitlab.listMergeRequests, mergeWhenGreen, createIssue, comment).",
      );
    }
    return t;
  };

  /** Project ids must be URL-encoded (`group/name` → `group%2Fname`). */
  const enc = (project: string): string => encodeURIComponent(project);

  const { call } = createHttpClient({
    baseUrl: () => `${(env.GITLAB_URL || "https://gitlab.com").replace(/\/+$/, "")}/api/v4`,
    auth: () => ({ "PRIVATE-TOKEN": token() }),
    label: "GitLab API",
    fetchImpl: opts.fetchImpl,
  });

  return {
    async listMergeRequests(project, state, limit) {
      const params = new URLSearchParams();
      if (state !== undefined) params.set("state", state);
      if (limit !== undefined) params.set("per_page", String(limit));
      const qs = params.toString();
      const data = await call(
        `/projects/${enc(project)}/merge_requests${qs ? `?${qs}` : ""}`,
      );
      const rows: RawMergeRequest[] = Array.isArray(data) ? data : [];
      return rows.map(toMergeRequest);
    },

    async getMrChecksState(project, iid) {
      const data = await call(
        `/projects/${enc(project)}/merge_requests/${iid}`,
      );
      const status: string | null | undefined =
        data?.head_pipeline?.status ?? data?.pipeline?.status ?? null;
      return toChecksState(status);
    },

    async mergeMr(project, iid) {
      const data = await call(
        `/projects/${enc(project)}/merge_requests/${iid}/merge`,
        { method: "PUT" },
      );
      const state = data?.state ?? "";
      return { iid, merged: state === "merged", state };
    },

    async createIssue(project, fields) {
      const data = await call(`/projects/${enc(project)}/issues`, {
        method: "POST",
        body: {
          title: fields.title,
          ...(fields.description !== undefined
            ? { description: fields.description }
            : {}),
          ...(fields.labels !== undefined
            ? { labels: fields.labels.join(",") }
            : {}),
        },
      });
      return { iid: data?.iid ?? 0, webUrl: data?.web_url ?? "" };
    },

    async comment(project, kind, iid, body) {
      const resource = kind === "merge_request" ? "merge_requests" : "issues";
      const data = await call(
        `/projects/${enc(project)}/${resource}/${iid}/notes`,
        { method: "POST", body: { body } },
      );
      return { id: data?.id ?? 0 };
    },

    async createMergeRequest(project, fields) {
      const data = await call(`/projects/${enc(project)}/merge_requests`, {
        method: "POST",
        body: {
          source_branch: fields.sourceBranch,
          target_branch: fields.targetBranch,
          title: fields.title,
          ...(fields.description !== undefined
            ? { description: fields.description }
            : {}),
        },
      });
      return toMergeRequest(data ?? {});
    },

    async getMergeRequest(project, iid) {
      const data = await call(
        `/projects/${enc(project)}/merge_requests/${iid}`,
      );
      return toMergeRequest(data ?? {});
    },

    async triggerPipeline(project, ref) {
      const data = await call(`/projects/${enc(project)}/pipeline`, {
        method: "POST",
        body: { ref },
      });
      return toPipeline(data ?? {});
    },

    async getPipelineStatus(project, id) {
      const data = await call(`/projects/${enc(project)}/pipelines/${id}`);
      return toPipeline(data ?? {});
    },

    async getIssue(project, iid) {
      const data = await call(`/projects/${enc(project)}/issues/${iid}`);
      return toIssue(data ?? {});
    },

    async closeIssue(project, iid) {
      const data = await call(
        `/projects/${enc(project)}/issues/${iid}?state_event=close`,
        { method: "PUT" },
      );
      return { iid: data?.iid ?? iid, state: data?.state ?? "" };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: GitLabDeps = { gitlab: gitlabFetchPort() };
