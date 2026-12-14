import { assertInlineByteCount } from "@render-lab/media-contract";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HttpDeps } from "./client.js";
import { HTTP_RETRY } from "./retry.js";
import type { DownloadInput, DownloadResult } from "./types.js";

/**
 * Raw implementation of http.download.
 *
 * GETs `url` via `deps.http.fetch`, reads the response body, and returns it
 * base64-encoded with its content-type and byte length so a caller can persist
 * it (streaming to a future `tasks-storage` is the intended composition). It
 * **throws** on a network error or a `status >= 500` so the durable `HTTP_RETRY`
 * fires.
 */
export async function downloadImpl(
  ctx: TaskContext,
  input: DownloadInput,
  deps: HttpDeps = defaultDeps,
): Promise<DownloadResult> {
  const headers: Record<string, string> = { ...(input.headers ?? {}) };
  const res = await deps.http.fetch(input.url, { method: "GET", headers });

  if (res.status >= 500) {
    const detail = await res.text().catch(() => "");
    throw new Error(`http.download GET ${input.url} failed: ${res.status} ${detail}`.trim());
  }

  // Older injected text-only ports still work for text payloads.
  const buf = res.arrayBuffer
    ? Buffer.from(await res.arrayBuffer())
    : Buffer.from(await res.text(), "utf8");
  if (buf.length > 0) assertInlineByteCount(buf.length);
  return {
    url: input.url,
    status: res.status,
    contentType: res.headers.get("content-type") ?? "",
    base64: buf.toString("base64"),
    bytes: buf.length,
  };
}

/** Fetch a resource and return it base64-encoded. */
export const download = task({ name: "http.download", retry: HTTP_RETRY }, downloadImpl);
