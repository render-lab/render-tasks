import { task } from "@renderinc/sdk/workflows";
import { isRetryable } from "@render-lab/tasks-core";
import { defaultDeps, type ScrapeDeps } from "./client.js";
import { SCRAPE_RETRY } from "./retry.js";
import type { FetchInput, FetchResult } from "./types.js";

/**
 * Raw implementation of scrape.fetch. Throws on 429/5xx so the durable retry
 * policy re-runs the fetch; returns other non-2xx (e.g. 404) to the caller so a
 * genuine client error doesn't burn retries or fail the whole workflow.
 */
export async function fetchUrlImpl(
  input: FetchInput,
  deps: ScrapeDeps = defaultDeps,
): Promise<FetchResult> {
  const res = await deps.scrape.fetch(input.url, input.headers);
  if (isRetryable(res.status)) {
    throw new Error(`scrape.fetch ${input.url} failed: ${res.status}`);
  }
  return res;
}

/** scrape.fetch — fetch a URL and return status + body. */
export const fetchUrl = task(
  { name: "scrape.fetch", retry: SCRAPE_RETRY },
  fetchUrlImpl,
);
