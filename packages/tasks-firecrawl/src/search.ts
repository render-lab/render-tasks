import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type FirecrawlDeps } from "./client.js";
import { FIRECRAWL_RETRY } from "./retry.js";
import type { SearchInput, SearchResult } from "./types.js";

/** Raw implementation of firecrawl.search — a thin typed delegation to the port. */
export async function searchImpl(
  input: SearchInput,
  deps: FirecrawlDeps = defaultDeps,
): Promise<SearchResult> {
  return deps.firecrawl.search(input);
}

/** firecrawl.search — search the web/news with optional per-hit scraping. */
export const search = task(
  { name: "firecrawl.search", retry: FIRECRAWL_RETRY },
  searchImpl,
);
