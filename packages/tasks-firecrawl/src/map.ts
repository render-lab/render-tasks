import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_RETRY } from "./retry.js";
import type { MapInput, MapResult } from "./types.js";

/** Raw implementation of firecrawl.map — a thin typed delegation to the port. */
export async function mapImpl(
  ctx: TaskContext,
  input: MapInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<MapResult> {
  return deps.firecrawl.map(input);
}

/** Enumerate a site's links up to `limit`. */
export const map = task(
  { name: "firecrawl.map", retry: FIRECRAWL_RETRY },
  mapImpl,
);
