import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { buildUrl, defaultDeps, headersToRecord, type HttpDeps } from "./client.js";
import { HTTP_RETRY } from "./retry.js";
import type { Json, RequestInput, RequestResult } from "./types.js";

function isJsonContentType(contentType: string | null | undefined): boolean {
  return !!contentType && contentType.toLowerCase().includes("application/json");
}

/**
 * Raw implementation of http.request.
 *
 * Builds the URL from `query`, serializes an object `body` as JSON, and reads
 * the response body as text (parsing JSON when the response is JSON). It
 * **throws** on a network error or a `status >= 500` so the durable `HTTP_RETRY`
 * fires; 4xx responses are returned (they are not transient).
 */
export async function requestImpl(
  ctx: TaskContext,
  input: RequestInput,
  deps: HttpDeps = defaultDeps,
): Promise<RequestResult> {
  const method = input.method ?? "GET";
  const url = buildUrl(input.url, input.query);

  const headers: Record<string, string> = { ...(input.headers ?? {}) };
  let body: string | undefined;
  if (input.body !== undefined) {
    if (typeof input.body === "string") {
      body = input.body;
    } else {
      body = JSON.stringify(input.body);
      if (!hasHeader(headers, "content-type")) {
        headers["content-type"] = "application/json";
      }
    }
  }

  const res = await deps.http.fetch(url, { method, headers, body });

  if (res.status >= 500) {
    const detail = await res.text().catch(() => "");
    throw new Error(`http.request ${method} ${url} failed: ${res.status} ${detail}`.trim());
  }

  const text = await res.text();
  const result: RequestResult = {
    status: res.status,
    ok: res.ok,
    headers: headersToRecord(res.headers),
    body: text,
  };
  if (isJsonContentType(res.headers.get("content-type"))) {
    try {
      result.json = JSON.parse(text) as Json;
    } catch {
      // Leave `json` unset when the body is not valid JSON despite the header.
    }
  }
  return result;
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  return Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());
}

/** A HTTP call that retries transient 5xx/network errors. */
export const request = task(
  { name: "http.request", retry: HTTP_RETRY },
  requestImpl,
);
