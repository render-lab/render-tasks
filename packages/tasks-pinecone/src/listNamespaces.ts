import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { ListNamespacesInput, ListNamespacesResult } from "./types.js";

/**
 * Raw implementation of pinecone.listNamespaces. Rejects a page larger than
 * 1,000 items before the call; the port byte-bounds the serialized page against
 * the 4 MB task-result cap. Read-only, so PINECONE_RETRY is safe.
 */
export async function listNamespacesImpl(
  ctx: TaskContext,
  input: ListNamespacesInput,
  deps: PineconeDeps = defaultDeps,
): Promise<ListNamespacesResult> {
  if (input.limit !== undefined && input.limit > 1_000) {
    throw new Error(
      `pinecone.listNamespaces limit ${input.limit} exceeds the 1,000-item maximum. Lower the limit and page with paginationToken.`,
    );
  }
  return deps.pinecone.listNamespaces(input);
}

/** List an index's namespaces, one bounded page. */
export const listNamespaces = task(
  { name: "pinecone.listNamespaces", retry: PINECONE_RETRY },
  listNamespacesImpl,
);
