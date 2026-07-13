import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_TRIGGER_RETRY } from "./retry.js";
import type { FirecrawlJobRef, StartBatchScrapeInput } from "./types.js";

/**
 * Raw implementation of firecrawl.startBatchScrape. Starts a new remote batch
 * scrape job and returns its ref. Zero retries (FIRECRAWL_TRIGGER_RETRY): a
 * retried start would spawn a second job.
 */
export async function startBatchScrapeImpl(
  input: StartBatchScrapeInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<FirecrawlJobRef> {
  return deps.firecrawl.startBatchScrape(input);
}

/** firecrawl.startBatchScrape — start an async batch scrape job. */
export const startBatchScrape = task(
  { name: "firecrawl.startBatchScrape", retry: FIRECRAWL_TRIGGER_RETRY },
  startBatchScrapeImpl,
);
