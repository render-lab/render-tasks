import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { fetchUrlImpl } from "./fetchCore.js";
import { extractLinks } from "./html.js";
import { defaultDeps, type ScrapeDeps } from "./client.js";
import { SCRAPE_RETRY } from "./retry.js";
import type { FetchInput, LinksResult } from "./types.js";

/**
 * Raw implementation of scrape.extractLinks. Fetches the page and returns its
 * de-duplicated absolute links, resolved against the final URL.
 */
export async function extractPageLinksImpl(
  ctx: TaskContext,
  input: FetchInput,
  deps: ScrapeDeps = defaultDeps,
): Promise<LinksResult> {
  const res = await fetchUrlImpl(ctx, input, deps);
  return { url: res.url, links: extractLinks(res.body, res.url) };
}

/** Fetch a URL and return its absolute links. */
export const extractPageLinks = task(
  { name: "scrape.extractLinks", retry: SCRAPE_RETRY },
  extractPageLinksImpl,
);
