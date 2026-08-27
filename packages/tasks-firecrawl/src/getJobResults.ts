import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_RETRY } from "./retry.js";
import type { GetJobResultsInput, JobResultsPage } from "./types.js";

/**
 * Raw implementation of firecrawl.getJobResults. Fetches one bounded page of a
 * crawl/batch job's documents. Does not require the job to be completed, so a
 * caller can consume pages incrementally as they land. `cursor`/`nextCursor` are
 * opaque absolute URLs the port follows/forwards verbatim.
 */
export async function getJobResultsImpl(
  ctx: TaskContext,
  input: GetJobResultsInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<JobResultsPage> {
  return deps.firecrawl.getJobResults(input);
}

/** Read one bounded page of a job's scraped documents. */
export const getJobResults = task(
  { name: "firecrawl.getJobResults", retry: FIRECRAWL_RETRY },
  getJobResultsImpl,
);
