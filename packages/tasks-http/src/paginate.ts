import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { buildUrl, defaultDeps, getJsonPath, type HttpDeps } from "./client.js";
import { HTTP_RETRY } from "./retry.js";
import type { Json, PaginateInput, PaginateResult } from "./types.js";

/**
 * Parse the `next` URL from an RFC 5988 `Link` header (pure). Returns
 * `undefined` when there is no `rel="next"` link. Matches links of the form
 * `<https://api/next>; rel="next"`, tolerating extra params and whitespace.
 */
export function parseNextLink(link: string | null | undefined): string | undefined {
  if (!link) return undefined;
  for (const part of link.split(",")) {
    const match = part.match(/<([^>]+)>\s*;\s*(.+)/);
    if (!match) continue;
    const url = match[1]!;
    const params = match[2]!;
    if (/rel\s*=\s*"?\s*next\s*"?/i.test(params)) return url;
  }
  return undefined;
}

/**
 * Raw implementation of http.paginate.
 *
 * GETs `url` and follows the `Link` header's `rel="next"` link up to `maxPages`
 * (default 10) via `deps.http.fetch`, accumulating each parsed JSON body into
 * `pages`. When `itemsPath` is given, `getJsonPath` pulls an array out of each
 * page into a flat `items`. Stops when there is no `next` link. It **throws** on
 * a network error or a `status >= 500` so the durable `HTTP_RETRY` fires.
 */
export async function paginateImpl(
  ctx: TaskContext,
  input: PaginateInput,
  deps: HttpDeps = defaultDeps,
): Promise<PaginateResult> {
  const maxPages = input.maxPages ?? 10;
  const headers: Record<string, string> = { ...(input.headers ?? {}) };

  const pages: Json[] = [];
  const items: Json[] = [];
  let next: string | undefined = buildUrl(input.url, input.query);

  for (let page = 0; page < maxPages && next !== undefined; page++) {
    const url: string = next;
    const res = await deps.http.fetch(url, { method: "GET", headers });

    if (res.status >= 500) {
      const detail = await res.text().catch(() => "");
      throw new Error(`http.paginate GET ${url} failed: ${res.status} ${detail}`.trim());
    }

    const text = await res.text();
    let json: Json | undefined;
    try {
      json = JSON.parse(text) as Json;
    } catch {
      json = undefined;
    }
    if (json !== undefined) {
      pages.push(json);
      if (input.itemsPath !== undefined) {
        const arr = getJsonPath(json, input.itemsPath);
        if (Array.isArray(arr)) items.push(...arr);
      }
    }

    next = parseNextLink(res.headers.get("link"));
  }

  return { pages, items, count: input.itemsPath !== undefined ? items.length : pages.length };
}

/** Follow `Link` `rel="next"` pagination, retrying 5xx. */
export const paginate = task({ name: "http.paginate", retry: HTTP_RETRY }, paginateImpl);
