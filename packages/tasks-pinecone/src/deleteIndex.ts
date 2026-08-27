import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { DeleteIndexInput, DeleteIndexResult } from "./types.js";

/**
 * Raw implementation of pinecone.deleteIndex. Idempotent: the port normalizes a
 * 404 (already deleted) to success, so the convergent PINECONE_RETRY is safe to
 * re-run and always returns the same `{ name, deleted: true }`.
 */
export async function deleteIndexImpl(
  ctx: TaskContext,
  input: DeleteIndexInput,
  deps: PineconeDeps = defaultDeps,
): Promise<DeleteIndexResult> {
  await deps.pinecone.deleteIndex(input.name);
  return { name: input.name, deleted: true };
}

/** Delete an index; a missing index is success. */
export const deleteIndex = task(
  { name: "pinecone.deleteIndex", retry: PINECONE_RETRY },
  deleteIndexImpl,
);
