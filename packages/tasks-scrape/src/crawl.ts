import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { fetchUrlImpl } from "./fetchCore.js";
import { extractLinks, extractTitle } from "./html.js";
import { defaultDeps, type ScrapeDeps } from "./client.js";
import { SCRAPE_RETRY } from "./retry.js";
import type { CrawlInput, CrawlResult } from "./types.js";

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).host;
  } catch {
    return undefined;
  }
}

/**
 * Raw implementation of scrape.crawl. Bounded breadth-first walk from `startUrl`:
 * fetch a page, record its title, enqueue its links (same-host only when `sameHost`),
 * and stop at `maxPages`. Visited URLs are de-duplicated. Kept a single bounded loop
 * so the whole crawl is one durable run.
 */
export async function crawlImpl(
  ctx: TaskContext,
  input: CrawlInput,
  deps: ScrapeDeps = defaultDeps,
): Promise<CrawlResult> {
  const maxPages = input.maxPages ?? 10;
  const sameHost = input.sameHost ?? true;
  const startHost = hostOf(input.startUrl);
  const visited = new Set<string>();
  const queue: string[] = [input.startUrl];
  const pages: { url: string; title: string }[] = [];

  while (queue.length > 0 && pages.length < maxPages) {
    const next = queue.shift()!;
    if (visited.has(next)) continue;
    visited.add(next);

    const res = await fetchUrlImpl(ctx, { url: next, headers: input.headers }, deps);
    if (!res.ok) continue; // skip client errors; retryable statuses already threw
    pages.push({ url: res.url, title: extractTitle(res.body) });

    for (const link of extractLinks(res.body, res.url)) {
      if (visited.has(link)) continue;
      if (sameHost && hostOf(link) !== startHost) continue;
      queue.push(link);
    }
  }

  return { pages };
}

/** Bounded BFS crawl following same-host links from a start URL. */
export const crawl = task(
  { name: "scrape.crawl", retry: SCRAPE_RETRY },
  crawlImpl,
);
