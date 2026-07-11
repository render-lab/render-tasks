import { task } from "@renderinc/sdk/workflows";
import { fetchUrlImpl } from "./fetch.js";
import { parseSitemap } from "./html.js";
import { defaultDeps, type ScrapeDeps } from "./client.js";
import { SCRAPE_RETRY } from "./retry.js";
import type { FetchInput, SitemapResult } from "./types.js";

/**
 * Raw implementation of scrape.sitemap. Fetches a sitemap.xml and returns the URLs
 * from its <loc> entries (handles both <urlset> and <sitemapindex> documents).
 */
export async function sitemapImpl(
  input: FetchInput,
  deps: ScrapeDeps = defaultDeps,
): Promise<SitemapResult> {
  const res = await fetchUrlImpl(input, deps);
  return { url: res.url, urls: parseSitemap(res.body) };
}

/** scrape.sitemap — fetch a sitemap.xml and return its listed URLs. */
export const sitemap = task(
  { name: "scrape.sitemap", retry: SCRAPE_RETRY },
  sitemapImpl,
);
