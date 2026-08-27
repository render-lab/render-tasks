import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_TRIGGER_RETRY } from "./retry.js";
import type { ExtractJobRef, StartExtractInput } from "./types.js";

/**
 * Raw implementation of firecrawl.startExtract. Validates that the request has
 * at least one URL or a prompt before spending a call — Firecrawl rejects a
 * request with neither. Zero retries (FIRECRAWL_TRIGGER_RETRY): a retried start
 * would spawn a second job.
 */
export async function startExtractImpl(
  ctx: TaskContext,
  input: StartExtractInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<ExtractJobRef> {
  if ((!input.urls || input.urls.length === 0) && !input.prompt) {
    throw new Error("firecrawl.startExtract requires at least one URL or a prompt.");
  }
  return deps.firecrawl.startExtract(input);
}

/** Start an async structured-extraction job. */
export const startExtract = task(
  { name: "firecrawl.startExtract", retry: FIRECRAWL_TRIGGER_RETRY },
  startExtractImpl,
);
