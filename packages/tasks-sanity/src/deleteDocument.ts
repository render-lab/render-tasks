import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { DeleteDocumentInput, DeleteResult } from "./types.js";

/**
 * Raw implementation of sanity.deleteDocument. Deleting by id is idempotent —
 * a repeat delete of an already-removed document is a no-op — so replay under
 * SANITY_RETRY converges.
 */
export async function deleteDocumentImpl(
  ctx: TaskContext,
  input: DeleteDocumentInput,
  deps: SanityDeps = defaultDeps,
): Promise<DeleteResult> {
  const deletedIds = await deps.sanity.delete(input.id);
  return { deletedIds };
}

/** Remove a single document by `_id`. */
export const deleteDocument = task(
  { name: "sanity.deleteDocument", retry: SANITY_RETRY },
  deleteDocumentImpl,
);
