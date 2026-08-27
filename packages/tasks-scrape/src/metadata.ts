import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { fetchUrlImpl } from "./fetchCore.js";
import { extractMetadata } from "./html.js";
import { defaultDeps, type ScrapeDeps } from "./client.js";
import { SCRAPE_RETRY } from "./retry.js";
import type { FetchInput, MetadataResult } from "./types.js";

/**
 * Raw implementation of scrape.extractMetadata. Fetches the page and parses its
 * <title>, description, OpenGraph og:* tags, and canonical link.
 */
export async function extractPageMetadataImpl(
  ctx: TaskContext,
  input: FetchInput,
  deps: ScrapeDeps = defaultDeps,
): Promise<MetadataResult> {
  const res = await fetchUrlImpl(ctx, input, deps);
  return { url: res.url, ...extractMetadata(res.body) };
}

/** Fetch a URL and return its head metadata. */
export const extractPageMetadata = task(
  { name: "scrape.extractMetadata", retry: SCRAPE_RETRY },
  extractPageMetadataImpl,
);
