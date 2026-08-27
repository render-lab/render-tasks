import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_AWAIT_RETRY } from "./retry.js";
import type { AwaitJobInput, FirecrawlJobState } from "./types.js";

/**
 * Raw implementation of firecrawl.awaitBatchScrape. Same poll-by-throwing
 * terminal-state policy as awaitCrawl, using the `"batch"` kind: throw a
 * progress error while `scraping`, a terminal error for `failed`/`cancelled`,
 * and return only the completed state.
 */
export async function awaitBatchScrapeImpl(
  ctx: TaskContext,
  input: AwaitJobInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<FirecrawlJobState> {
  const state = await deps.firecrawl.getJobState("batch", input.jobId);
  switch (state.status) {
    case "completed":
      return state;
    case "scraping":
      throw new Error(`Firecrawl batch scrape ${input.jobId} is still scraping.`);
    case "failed":
    case "cancelled":
      throw new Error(
        `Firecrawl batch scrape ${input.jobId} ended with status ${state.status}.`,
      );
    default: {
      const exhaustive: never = state.status;
      throw new Error(`Unknown Firecrawl batch scrape status: ${exhaustive}`);
    }
  }
}

/** Block until a batch scrape completes, or throw on failure. */
export const awaitBatchScrape = task(
  { name: "firecrawl.awaitBatchScrape", retry: FIRECRAWL_AWAIT_RETRY },
  awaitBatchScrapeImpl,
);
