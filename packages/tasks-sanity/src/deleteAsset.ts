import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { DeleteAssetInput, DeleteResult } from "./types.js";

/**
 * Raw implementation of sanity.deleteAsset. Removes an asset document by id.
 * Idempotent — a repeat delete of an already-removed asset is a no-op — so
 * replay under SANITY_RETRY converges. The asset must not be referenced by any
 * document, or Sanity rejects the delete.
 */
export async function deleteAssetImpl(
  ctx: TaskContext,
  input: DeleteAssetInput,
  deps: SanityDeps = defaultDeps,
): Promise<DeleteResult> {
  const deletedIds = await deps.sanity.deleteAsset(input.id);
  return { deletedIds };
}

/** Remove an asset document by id. */
export const deleteAsset = task(
  { name: "sanity.deleteAsset", retry: SANITY_RETRY },
  deleteAssetImpl,
);
