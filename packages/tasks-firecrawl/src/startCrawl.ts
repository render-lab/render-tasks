import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_TRIGGER_RETRY } from "./retry.js";
import type { FirecrawlJobRef, StartCrawlInput } from "./types.js";

/**
 * Raw implementation of firecrawl.startCrawl. Starts a new remote crawl job and
 * returns its ref. Zero retries (FIRECRAWL_TRIGGER_RETRY): a retried start would
 * spawn a second job, so a caller resumes via awaitCrawl/getJobResults instead.
 */
export async function startCrawlImpl(
  ctx: TaskContext,
  input: StartCrawlInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<FirecrawlJobRef> {
  return deps.firecrawl.startCrawl(input);
}

/** Start an async crawl job. */
export const startCrawl = task(
  { name: "firecrawl.startCrawl", retry: FIRECRAWL_TRIGGER_RETRY },
  startCrawlImpl,
);
