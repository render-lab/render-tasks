import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_NO_RETRY } from "./retry.js";
import type { EntryDTO, UpdateEntryInput } from "./types.js";

/**
 * Raw implementation of contentful.updateEntry. Replaces the entry's fields at a
 * known `version` (optimistic concurrency). Registered with CONTENTFUL_NO_RETRY:
 * the write consumes and bumps the version, so a blind replay would 409 — re-read
 * with getEntry and re-issue on conflict.
 */
export async function updateEntryImpl(
  ctx: TaskContext,
  input: UpdateEntryInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<EntryDTO> {
  if (input.id.trim() === "") {
    throw new Error("contentful.updateEntry requires a nonempty id.");
  }
  return deps.contentful.updateEntry(input);
}

/** Update an entry's fields at a known version. */
export const updateEntry = task(
  { name: "contentful.updateEntry", retry: CONTENTFUL_NO_RETRY },
  updateEntryImpl,
);
