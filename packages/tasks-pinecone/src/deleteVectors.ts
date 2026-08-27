import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { DeleteVectorsInput, DeleteVectorsResult } from "./types.js";

/**
 * Raw implementation of pinecone.deleteVectors. Enforces exactly one delete mode
 * — `ids`, `deleteAll`, or `filter` — so an ambiguous request can't silently
 * delete more than intended. Idempotent: the port normalizes a missing
 * namespace to success, so PINECONE_RETRY is safe.
 */
export async function deleteVectorsImpl(
  ctx: TaskContext,
  input: DeleteVectorsInput,
  deps: PineconeDeps = defaultDeps,
): Promise<DeleteVectorsResult> {
  const modes = (["ids", "deleteAll", "filter"] as const).filter((k) => k in input);
  if (modes.length !== 1) {
    throw new Error(
      `pinecone.deleteVectors requires exactly one of ids, deleteAll, or filter; got ${modes.length === 0 ? "none" : modes.join(", ")}.`,
    );
  }
  await deps.pinecone.deleteVectors(input);
  return { deleted: true };
}

/** Delete by IDs, filter, or the whole namespace. */
export const deleteVectors = task(
  { name: "pinecone.deleteVectors", retry: PINECONE_RETRY },
  deleteVectorsImpl,
);
