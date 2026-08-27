import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_NO_RETRY } from "./retry.js";
import type { EntryDTO, PublishEntryInput } from "./types.js";

/**
 * Raw implementation of contentful.publishEntry. Publishes an entry at a known
 * `version`. Registered with CONTENTFUL_NO_RETRY because publish consumes and
 * bumps the version — re-read with getEntry and re-issue on a 409.
 */
export async function publishEntryImpl(
  ctx: TaskContext,
  input: PublishEntryInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<EntryDTO> {
  if (input.id.trim() === "") {
    throw new Error("contentful.publishEntry requires a nonempty id.");
  }
  return deps.contentful.publishEntry(input);
}

/** Publish an entry at a known version. */
export const publishEntry = task(
  { name: "contentful.publishEntry", retry: CONTENTFUL_NO_RETRY },
  publishEntryImpl,
);
