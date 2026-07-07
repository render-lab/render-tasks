import type { FetchResult } from "./types.js";

/**
 * The slice of the network the tasks need. The default port uses global `fetch`;
 * a Firecrawl/Browserbase-backed port (JS rendering) is a drop-in replacement.
 */
export interface ScrapePort {
  fetch(url: string, headers?: Record<string, string>): Promise<FetchResult>;
}

export interface ScrapeDeps {
  scrape: ScrapePort;
}

/** Minimal fetch shape the default port uses (keeps it unit-testable). */
export type FetchLike = (
  url: string,
  init: { headers?: Record<string, string>; redirect: "follow" },
) => Promise<{
  url: string;
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

/** Default scrape port backed by global `fetch`. */
export function fetchPort(opts: { fetchImpl?: FetchLike } = {}): ScrapePort {
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  return {
    async fetch(url, headers) {
      const res = await doFetch(url, { headers, redirect: "follow" });
      const body = await res.text();
      return {
        url: res.url || url,
        status: res.status,
        ok: res.ok,
        contentType: res.headers.get("content-type") ?? "",
        body,
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: ScrapeDeps = { scrape: fetchPort() };
