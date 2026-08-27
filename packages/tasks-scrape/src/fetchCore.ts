import type { TaskContext } from "@renderinc/sdk/workflows";
import { isRetryable } from "@render-lab/tasks-core";
import { defaultDeps, type ScrapeDeps } from "./client.js";
import type { FetchInput, FetchResult } from "./types.js";

/**
 * Raw implementation of scrape.fetch. Throws on 429/5xx so the durable retry
 * policy re-runs the fetch; returns other non-2xx (e.g. 404) to the caller so a
 * genuine client error doesn't burn retries or fail the whole workflow.
 *
 * Lives in this task-free module so the other scrape tasks (crawl, links,
 * metadata, …) can reuse the fetch logic without importing fetch.js and
 * registering scrape.fetch as a side effect of their own subpath.
 */
export async function fetchUrlImpl(
  ctx: TaskContext,
  input: FetchInput,
  deps: ScrapeDeps = defaultDeps,
): Promise<FetchResult> {
  const res = await deps.scrape.fetch(input.url, input.headers);
  if (isRetryable(res.status)) {
    throw new Error(`scrape.fetch ${input.url} failed: ${res.status}`);
  }
  return res;
}
