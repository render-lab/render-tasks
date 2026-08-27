import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { SearchInput, SearchResult } from "./types.js";

/**
 * Raw implementation of pinecone.search. Requires exactly one selector — a query
 * `vector` or an existing `id` — and a `topK` in 1..1,000. The port maps
 * score/values/metadata and byte-bounds the serialized result against the 4 MB
 * cap. Read-only, so PINECONE_RETRY is safe.
 */
export async function searchImpl(
  ctx: TaskContext,
  input: SearchInput,
  deps: PineconeDeps = defaultDeps,
): Promise<SearchResult> {
  const hasVector = "vector" in input;
  const hasId = "id" in input;
  if (hasVector === hasId) {
    throw new Error(
      "pinecone.search requires exactly one of vector or id as the query selector.",
    );
  }
  if (input.topK < 1 || input.topK > 1_000) {
    throw new Error(
      `pinecone.search topK ${input.topK} must be between 1 and 1,000.`,
    );
  }
  return deps.pinecone.search(input);
}

/** Top-K nearest neighbors by query vector or existing id. */
export const search = task(
  { name: "pinecone.search", retry: PINECONE_RETRY },
  searchImpl,
);
