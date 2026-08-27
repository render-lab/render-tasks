import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_NO_RETRY } from "./retry.js";
import type { EntryDTO, UnpublishEntryInput } from "./types.js";

/**
 * Raw implementation of contentful.unpublishEntry. Unpublishes an entry at a
 * known `version`. Registered with CONTENTFUL_NO_RETRY because it consumes and
 * bumps the version — re-read with getEntry and re-issue on a 409.
 */
export async function unpublishEntryImpl(
  ctx: TaskContext,
  input: UnpublishEntryInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<EntryDTO> {
  if (input.id.trim() === "") {
    throw new Error("contentful.unpublishEntry requires a nonempty id.");
  }
  return deps.contentful.unpublishEntry(input);
}

/** Unpublish an entry at a known version. */
export const unpublishEntry = task(
  { name: "contentful.unpublishEntry", retry: CONTENTFUL_NO_RETRY },
  unpublishEntryImpl,
);
