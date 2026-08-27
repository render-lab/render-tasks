import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_AWAIT_RETRY } from "./retry.js";
import type { AwaitJobInput, FirecrawlJobState } from "./types.js";

/**
 * Raw implementation of firecrawl.awaitCrawl. Poll-by-throwing: throw a
 * progress error while the crawl is still `scraping` so the fixed-interval
 * durable retry re-polls; throw a terminal error for `failed`/`cancelled` so a
 * failure is never retried as ordinary progress; return only the completed
 * state. Status handling is exhaustive.
 */
export async function awaitCrawlImpl(
  ctx: TaskContext,
  input: AwaitJobInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<FirecrawlJobState> {
  const state = await deps.firecrawl.getJobState("crawl", input.jobId);
  switch (state.status) {
    case "completed":
      return state;
    case "scraping":
      throw new Error(`Firecrawl crawl ${input.jobId} is still scraping.`);
    case "failed":
    case "cancelled":
      throw new Error(
        `Firecrawl crawl ${input.jobId} ended with status ${state.status}.`,
      );
    default: {
      const exhaustive: never = state.status;
      throw new Error(`Unknown Firecrawl crawl status: ${exhaustive}`);
    }
  }
}

/** Block until a crawl completes, or throw on failure. */
export const awaitCrawl = task(
  { name: "firecrawl.awaitCrawl", retry: FIRECRAWL_AWAIT_RETRY },
  awaitCrawlImpl,
);
