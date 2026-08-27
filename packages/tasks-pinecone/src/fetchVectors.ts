import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type PineconeDeps } from "./client.js";
import { PINECONE_RETRY } from "./retry.js";
import type { FetchVectorsInput, FetchVectorsResult } from "./types.js";

/**
 * Raw implementation of pinecone.fetchVectors. Rejects an empty ID list and more
 * than 1,000 IDs before the call; the port byte-bounds the serialized result
 * against the 4 MB cap. Read-only, so PINECONE_RETRY is safe.
 */
export async function fetchVectorsImpl(
  ctx: TaskContext,
  input: FetchVectorsInput,
  deps: PineconeDeps = defaultDeps,
): Promise<FetchVectorsResult> {
  if (input.ids.length === 0) {
    throw new Error("pinecone.fetchVectors requires at least one id.");
  }
  if (input.ids.length > 1_000) {
    throw new Error(
      `pinecone.fetchVectors accepts at most 1,000 ids per call; got ${input.ids.length}. Split the batch.`,
    );
  }
  return deps.pinecone.fetchVectors(input);
}

/** Fetch up to 1,000 vectors by ID, keyed by ID. */
export const fetchVectors = task(
  { name: "pinecone.fetchVectors", retry: PINECONE_RETRY },
  fetchVectorsImpl,
);
