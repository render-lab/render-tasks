import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_RETRY } from "./retry.js";
import type { DeleteInput, DeleteResult } from "./types.js";

/**
 * Raw implementation of strapi.delete. Removes a document by its stable
 * `documentId`. Idempotent — a repeat delete of an already-removed document is a
 * no-op — so replay under STRAPI_RETRY converges.
 */
export async function deleteDocumentImpl(
  ctx: TaskContext,
  input: DeleteInput,
  deps: StrapiDeps = defaultDeps,
): Promise<DeleteResult> {
  if (input.documentId.trim() === "") {
    throw new Error("strapi.delete requires a nonempty documentId.");
  }
  await deps.strapi.delete(input);
  return { documentId: input.documentId, deleted: true };
}

/** Delete a document by documentId. */
export const deleteDocument = task(
  { name: "strapi.delete", retry: STRAPI_RETRY },
  deleteDocumentImpl,
);
