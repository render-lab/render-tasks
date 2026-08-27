import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_RETRY } from "./retry.js";
import type { EntryDTO, GetEntryInput } from "./types.js";

/**
 * Raw implementation of contentful.getEntry. Reads the entry via the Management
 * API so the returned `version` can seed a subsequent update/publish. A read, so
 * replay under CONTENTFUL_RETRY is safe.
 */
export async function getEntryImpl(
  ctx: TaskContext,
  input: GetEntryInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<EntryDTO> {
  if (input.id.trim() === "") {
    throw new Error("contentful.getEntry requires a nonempty id.");
  }
  return deps.contentful.getEntry(input.id);
}

/** Read one entry with its current version (Management API). */
export const getEntry = task(
  { name: "contentful.getEntry", retry: CONTENTFUL_RETRY },
  getEntryImpl,
);
