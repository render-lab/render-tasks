import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  Json,
  JiraIssue,
  JiraIssueDetail,
  JiraTransition,
} from "./types.js";

export type { FetchLike };

/** A Jira issue `fields` object as posted to the REST API (JSON-serializable). */
export type JiraFields = { [key: string]: Json };

/** The slice of Jira the tasks need. Impls depend on this port; tests fake it. */
export interface JiraPort {
  /** Jira site base URL (e.g. `https://acme.atlassian.net`) for building browse links. */
  readonly baseUrl: string;
  createIssue(fields: JiraFields): Promise<{ id: string; key: string }>;
  /** Move an issue; `to` is a transition name (resolved to id) or a transition id. */
  transition(issueKey: string, to: string): Promise<void>;
  comment(issueKey: string, body: string): Promise<{ id: string }>;
  search(jql: string, limit: number): Promise<JiraIssue[]>;
  /** Fetch a single issue by key, mapped to a flat DTO. */
  getIssue(issueKey: string): Promise<JiraIssueDetail>;
  /** Set fields on an issue (PUT `/issue/{key}`; empty 204 body). */
  updateIssue(issueKey: string, fields: JiraFields): Promise<void>;
  /** Assign an issue to an account (PUT `/issue/{key}/assignee`; empty 204 body). */
  assignIssue(issueKey: string, accountId: string): Promise<void>;
  /** List the transitions available on an issue from its current status. */
  listTransitions(issueKey: string): Promise<JiraTransition[]>;
  /** Link two issues by link-type name (POST `/issueLink`; empty 204 body). */
  linkIssues(
    type: string,
    inwardIssue: string,
    outwardIssue: string,
  ): Promise<void>;
  /** Attach a file to an issue (multipart POST `/issue/{key}/attachments`). */
  addAttachment(
    issueKey: string,
    filename: string,
    content: string,
  ): Promise<{ id: string; filename: string }>;
}

export interface JiraDeps {
  jira: JiraPort;
}

/**
 * Wrap plain text as a minimal Atlassian Document Format (ADF) doc. Jira Cloud
 * REST v3 requires ADF for `description` and comment bodies. One paragraph per
 * line so multi-line input keeps its breaks.
 */
export function textToAdf(text: string): Json {
  const lines = text.split("\n");
  return {
    type: "doc",
    version: 1,
    content: lines.map((line) => ({
      type: "paragraph",
      content: line ? [{ type: "text", text: line }] : [],
    })),
  };
}

/**
 * Map a raw Jira issue payload (from `GET /issue/{key}`) to a flat JSON DTO.
 * Never leaks the vendor shape: pulls the fields the tasks expose and builds the
 * browse `url` from the site base.
 */
export function toIssueDTO(raw: any, baseUrl: string): JiraIssueDetail {
  const key = String(raw?.key);
  const fields = raw?.fields ?? {};
  return {
    key,
    summary: fields.summary ?? "",
    status: fields.status?.name ?? "",
    assignee: fields.assignee?.displayName ?? null,
    issueType: fields.issuetype?.name ?? "",
    url: `${baseUrl}/browse/${key}`,
  };
}

/**
 * Default Jira port backed by the Jira Cloud REST v3 API.
 *
 * Credentials are read lazily on first call (never at import), so importing the
 * package does not require Jira secrets. Uses HTTP Basic auth
 * (`base64(email:token)`). A non-2xx response throws so the durable task retry
 * fires. Vendor-side retries are not applicable (raw `fetch`).
 */
export function httpPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): JiraPort {
  const env = opts.env ?? process.env;

  const required = (name: string): string => {
    const v = env[name];
    if (!v) {
      throw new Error(`${name} is required for the Jira tasks.`);
    }
    return v;
  };

  const base = (): string => required("JIRA_BASE_URL").replace(/\/+$/, "");

  const authHeader = (): string => {
    const email = required("JIRA_EMAIL");
    const token = required("JIRA_API_TOKEN");
    return `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
  };

  // HTTP Basic auth read lazily per call; `accept` rounds out the request the
  // Jira Cloud REST v3 API expects. `content-type: application/json` is the
  // shared client's default.
  const { call: httpCall } = createHttpClient({
    baseUrl: () => `${base()}/rest/api/3`,
    auth: () => ({ authorization: authHeader(), accept: "application/json" }),
    label: "Jira API",
    fetchImpl: opts.fetchImpl,
  });

  // Adapt the shared client to this port's `(method, path, body)` shape. Read
  // the response as text so an empty body (e.g. a 204 from a transition) never
  // hits `res.json()`; `callJson` reproduces the old `text ? parse : {}`.
  const call = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ text: string }> => {
    const text: string = await httpCall(path, {
      method,
      responseType: "text",
      ...(body === undefined ? {} : { body }),
    });
    return { text };
  };

  const callJson = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<any> => {
    const { text } = await call(method, path, body);
    return text ? JSON.parse(text) : {};
  };

  return {
    get baseUrl() {
      return base();
    },
    async createIssue(fields) {
      const data = await callJson("POST", "/issue", { fields });
      return { id: String(data.id), key: String(data.key) };
    },
    async transition(issueKey, to) {
      // Resolve a transition name to its id; ids pass straight through.
      const list = await callJson(
        "GET",
        `/issue/${encodeURIComponent(issueKey)}/transitions`,
      );
      const transitions: Array<{ id: string; name: string }> =
        list.transitions ?? [];
      const match = transitions.find(
        (t) => t.id === to || t.name.toLowerCase() === to.toLowerCase(),
      );
      const id = match ? match.id : to;
      await call("POST", `/issue/${encodeURIComponent(issueKey)}/transitions`, {
        transition: { id },
      });
    },
    async comment(issueKey, body) {
      const data = await callJson(
        "POST",
        `/issue/${encodeURIComponent(issueKey)}/comment`,
        { body: textToAdf(body) },
      );
      return { id: String(data.id) };
    },
    async search(jql, limit) {
      const data = await callJson("POST", "/search", { jql, maxResults: limit });
      const b = base();
      const issues: any[] = data.issues ?? [];
      return issues.map((i) => ({
        key: String(i.key),
        summary: i.fields?.summary ?? "",
        status: i.fields?.status?.name ?? "",
        url: `${b}/browse/${i.key}`,
      }));
    },
    async getIssue(issueKey) {
      const data = await callJson(
        "GET",
        `/issue/${encodeURIComponent(issueKey)}`,
      );
      return toIssueDTO(data, base());
    },
    async updateIssue(issueKey, fields) {
      await call("PUT", `/issue/${encodeURIComponent(issueKey)}`, { fields });
    },
    async assignIssue(issueKey, accountId) {
      await call("PUT", `/issue/${encodeURIComponent(issueKey)}/assignee`, {
        accountId,
      });
    },
    async listTransitions(issueKey) {
      const data = await callJson(
        "GET",
        `/issue/${encodeURIComponent(issueKey)}/transitions`,
      );
      const transitions: any[] = data.transitions ?? [];
      return transitions.map((t) => ({
        id: String(t.id),
        name: String(t.name),
        toStatus: t.to?.name ?? "",
      }));
    },
    async linkIssues(type, inwardIssue, outwardIssue) {
      await call("POST", "/issueLink", {
        type: { name: type },
        inwardIssue: { key: inwardIssue },
        outwardIssue: { key: outwardIssue },
      });
    },
    async addAttachment(issueKey, filename, content) {
      // Jira attachments are multipart/form-data with a single `file` part and
      // require the CSRF-bypass header. Build the body by hand and send it as a
      // pre-serialized `rawBody`, overriding the client's JSON content-type.
      const boundary = `----renderTasksJira${Date.now().toString(16)}`;
      const rawBody =
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n` +
        `Content-Type: application/octet-stream\r\n\r\n` +
        `${content}\r\n` +
        `--${boundary}--\r\n`;
      const data = await httpCall(
        `/issue/${encodeURIComponent(issueKey)}/attachments`,
        {
          method: "POST",
          rawBody,
          headers: {
            "content-type": `multipart/form-data; boundary=${boundary}`,
            "X-Atlassian-Token": "no-check",
          },
        },
      );
      // The endpoint returns an array of created attachments; take the first.
      const first = Array.isArray(data) ? data[0] : data;
      return { id: String(first?.id), filename: String(first?.filename) };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: JiraDeps = {
  jira: httpPort(),
};
