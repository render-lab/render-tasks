import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_RETRY } from "./retry.js";
import type { EntryCollection, GetEntriesInput } from "./types.js";

/**
 * Raw implementation of contentful.getEntries. Queries published entries via the
 * Delivery API (byte-bounded). A read, so replay under CONTENTFUL_RETRY is safe.
 */
export async function getEntriesImpl(
  ctx: TaskContext,
  input: GetEntriesInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<EntryCollection> {
  return deps.contentful.getEntries(input.query ?? {});
}

/** Query published entries (Delivery API). */
export const getEntries = task(
  { name: "contentful.getEntries", retry: CONTENTFUL_RETRY },
  getEntriesImpl,
);
