import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_NO_RETRY } from "./retry.js";
import type { CreateEntryInput, EntryDTO } from "./types.js";

/**
 * Raw implementation of contentful.createEntry. Creates an entry of the given
 * content type with locale-keyed fields; supply `entryId` to create with a known
 * id (`PUT /entries/:id`). Registered with CONTENTFUL_NO_RETRY: a POST create
 * assigns a fresh id, so a blind replay would duplicate (ADR-0018) — pass
 * `entryId` and drive replays through update for at-most-once semantics.
 */
export async function createEntryImpl(
  ctx: TaskContext,
  input: CreateEntryInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<EntryDTO> {
  if (input.contentType.trim() === "") {
    throw new Error("contentful.createEntry requires a contentType id.");
  }
  return deps.contentful.createEntry(input);
}

/** Create an entry (Management API). */
export const createEntry = task(
  { name: "contentful.createEntry", retry: CONTENTFUL_NO_RETRY },
  createEntryImpl,
);
