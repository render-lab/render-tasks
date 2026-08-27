import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_CANCEL_RETRY } from "./retry.js";
import type { CancelJobInput, CancelJobResult } from "./types.js";

/**
 * Raw implementation of firecrawl.cancelBatchScrape. Idempotent: the port
 * normalizes a 404 to `{ status: "cancelled" }`, so the cancel retry policy is
 * safe to re-run.
 */
export async function cancelBatchScrapeImpl(
  ctx: TaskContext,
  input: CancelJobInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<CancelJobResult> {
  return deps.firecrawl.cancelJob("batch", input.jobId);
}

/** Cancel a running batch scrape job. */
export const cancelBatchScrape = task(
  { name: "firecrawl.cancelBatchScrape", retry: FIRECRAWL_CANCEL_RETRY },
  cancelBatchScrapeImpl,
);
