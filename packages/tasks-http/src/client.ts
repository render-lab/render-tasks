import type { Json } from "./types.js";

/** Minimal response shape the tasks read (a `Response`/`Headers`-like). */
export interface FetchResponse {
  status: number;
  ok: boolean;
  headers: FetchHeaders;
  text(): Promise<string>;
  arrayBuffer?(): Promise<ArrayBuffer>;
}

/**
 * The slice of `Headers` the tasks need: `.get` for content-type, plus a way to
 * enumerate into a plain record. Both the built-in `Headers` and a `Map` used in
 * tests satisfy this (`forEach(value, key)`).
 */
export interface FetchHeaders {
  get(name: string): string | null | undefined;
  forEach?(cb: (value: string, key: string) => void): void;
  [Symbol.iterator]?(): IterableIterator<[string, string]>;
}

/** Minimal fetch shape the port uses (keeps the port unit-testable). */
export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
  },
) => Promise<FetchResponse>;

/** The slice of the network the tasks depend on; tests fake it. */
export interface HttpPort {
  fetch: FetchLike;
}

export interface HttpDeps {
  http: HttpPort;
}

/** Default deps backed by the global `fetch`. */
export const defaultDeps: HttpDeps = {
  http: { fetch: fetch as unknown as FetchLike },
};

/** Append `query` params to `url` (pure). Returns `url` unchanged when empty. */
export function buildUrl(url: string, query?: Record<string, string>): string {
  if (!query || Object.keys(query).length === 0) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) params.set(k, v);
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}${params.toString()}`;
}

/** Flatten a `Headers`/`Map`-like into a plain record (pure). */
export function headersToRecord(h: FetchHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof h.forEach === "function") {
    h.forEach((value, key) => {
      out[key] = value;
    });
  } else if (typeof h[Symbol.iterator] === "function") {
    for (const [k, v] of h as Iterable<[string, string]>) out[k] = v;
  }
  return out;
}

/**
 * Look up a dot-path (`"a.b.c"`) in a JSON value (pure). Returns `undefined`
 * when any segment is missing or the value is not an object at that depth.
 */
export function getJsonPath(json: Json | undefined, path: string): Json | undefined {
  if (json === undefined) return undefined;
  let cur: Json | undefined = json;
  for (const seg of path.split(".")) {
    if (seg === "") continue;
    if (cur === null || typeof cur !== "object" || Array.isArray(cur)) {
      return undefined;
    }
    cur = (cur as { [k: string]: Json })[seg];
    if (cur === undefined) return undefined;
  }
  return cur;
}
