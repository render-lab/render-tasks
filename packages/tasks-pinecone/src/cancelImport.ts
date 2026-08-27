import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { CancelImportInput, CancelImportResult } from "./types.js";

/**
 * Raw implementation of pinecone.cancelImport. Idempotent: the port normalizes a
 * not-found or already-terminal import to success, so the convergent
 * PINECONE_RETRY always returns the same `{ indexName, importId, cancelled: true }`.
 */
export async function cancelImportImpl(
  ctx: TaskContext,
  input: CancelImportInput,
  deps: PineconeDeps = defaultDeps,
): Promise<CancelImportResult> {
  await deps.pinecone.cancelImport(input.indexName, input.importId);
  return { indexName: input.indexName, importId: input.importId, cancelled: true };
}

/** Cancel a bulk import; absent or terminal is success. */
export const cancelImport = task(
  { name: "pinecone.cancelImport", retry: PINECONE_RETRY },
  cancelImportImpl,
);
