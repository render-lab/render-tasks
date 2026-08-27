import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_RETRY } from "./retry.js";
import type { DeleteEntryInput } from "./types.js";

export interface DeleteEntryResult {
  id: string;
  deleted: true;
}

/**
 * Raw implementation of contentful.deleteEntry. Deletes an entry by id; the port
 * swallows a 404 so a repeat delete is a no-op, making this idempotent and safe
 * under CONTENTFUL_RETRY. The entry must be unpublished first (Contentful rejects
 * deleting a published entry) — use contentful.unpublishEntry beforehand.
 */
export async function deleteEntryImpl(
  ctx: TaskContext,
  input: DeleteEntryInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<DeleteEntryResult> {
  if (input.id.trim() === "") {
    throw new Error("contentful.deleteEntry requires a nonempty id.");
  }
  await deps.contentful.deleteEntry(input.id);
  return { id: input.id, deleted: true };
}

/** Delete an entry by id (must be unpublished first). */
export const deleteEntry = task(
  { name: "contentful.deleteEntry", retry: CONTENTFUL_RETRY },
  deleteEntryImpl,
);
