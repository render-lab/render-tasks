import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_CANCEL_RETRY } from "./retry.js";
import type { CancelJobInput, CancelJobResult } from "./types.js";

/**
 * Raw implementation of firecrawl.cancelCrawl. Idempotent: the port normalizes a
 * 404 (already finished/expired) to `{ status: "cancelled" }`, so the cancel
 * retry policy is safe to re-run.
 */
export async function cancelCrawlImpl(
  ctx: TaskContext,
  input: CancelJobInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<CancelJobResult> {
  return deps.firecrawl.cancelJob("crawl", input.jobId);
}

/** Cancel a running crawl job. */
export const cancelCrawl = task(
  { name: "firecrawl.cancelCrawl", retry: FIRECRAWL_CANCEL_RETRY },
  cancelCrawlImpl,
);
