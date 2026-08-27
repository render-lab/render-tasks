import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { DeleteNamespaceInput, DeleteNamespaceResult } from "./types.js";

/**
 * Raw implementation of pinecone.deleteNamespace. Idempotent: the port
 * normalizes a 404 (already absent) to success, so the convergent PINECONE_RETRY
 * always returns the same `{ indexName, name, deleted: true }`.
 */
export async function deleteNamespaceImpl(
  ctx: TaskContext,
  input: DeleteNamespaceInput,
  deps: PineconeDeps = defaultDeps,
): Promise<DeleteNamespaceResult> {
  await deps.pinecone.deleteNamespace(input.indexName, input.name);
  return { indexName: input.indexName, name: input.name, deleted: true };
}

/** Delete a namespace; a missing namespace is success. */
export const deleteNamespace = task(
  { name: "pinecone.deleteNamespace", retry: PINECONE_RETRY },
  deleteNamespaceImpl,
);
