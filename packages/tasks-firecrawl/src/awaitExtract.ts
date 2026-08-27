import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_AWAIT_RETRY } from "./retry.js";
import type { AwaitExtractInput, ExtractResult } from "./types.js";

/**
 * Raw implementation of firecrawl.awaitExtract. Poll-by-throwing: throw a
 * progress error while the extraction is still `processing` so the
 * fixed-interval durable retry re-polls; throw the vendor error for
 * `failed`/`cancelled`; return only the completed result (bounded by
 * `maxOutputBytes` in the port). Status handling is exhaustive.
 */
export async function awaitExtractImpl(
  ctx: TaskContext,
  input: AwaitExtractInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<ExtractResult> {
  const state = await deps.firecrawl.getExtract(input.jobId, input.maxOutputBytes);
  switch (state.status) {
    case "completed":
      return state;
    case "processing":
      throw new Error(`Firecrawl extract ${input.jobId} is still processing.`);
    case "failed":
    case "cancelled":
      throw new Error(
        `Firecrawl extract ${input.jobId} ended with status ${state.status}: ${state.error}`,
      );
    default: {
      const exhaustive: never = state;
      throw new Error(`Unknown Firecrawl extract state: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** Block until an extraction completes, or throw on failure. */
export const awaitExtract = task(
  { name: "firecrawl.awaitExtract", retry: FIRECRAWL_AWAIT_RETRY },
  awaitExtractImpl,
);
