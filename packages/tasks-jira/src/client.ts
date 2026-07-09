import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type { Json, JiraIssue } from "./types.js";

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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: JiraDeps = {
  jira: httpPort(),
};
