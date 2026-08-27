import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_RETRY } from "./retry.js";
import type { ScrapeInput, ScrapeResult } from "./types.js";

/** Raw implementation of firecrawl.scrape — a thin typed delegation to the port. */
export async function scrapeImpl(
  ctx: TaskContext,
  input: ScrapeInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<ScrapeResult> {
  return deps.firecrawl.scrape(input);
}

/** Scrape one URL into a bounded document. */
export const scrape = task(
  { name: "firecrawl.scrape", retry: FIRECRAWL_RETRY },
  scrapeImpl,
);
