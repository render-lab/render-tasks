import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, enforceResultBytes, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { GetDocumentsInput, GetDocumentsResult } from "./types.js";

/** Cap on ids per multi-get, to keep the request and result bounded. */
const MAX_IDS = 1_000;

/**
 * Raw implementation of sanity.getDocuments. Batch-fetches documents by id;
 * each result slot is `null` where the document is absent. A read, so replay
 * under SANITY_RETRY is safe.
 */
export async function getDocumentsImpl(
  ctx: TaskContext,
  input: GetDocumentsInput,
  deps: SanityDeps = defaultDeps,
): Promise<GetDocumentsResult> {
  if (input.ids.length === 0) {
    throw new Error("sanity.getDocuments requires at least one id.");
  }
  if (input.ids.length > MAX_IDS) {
    throw new Error(
      `sanity.getDocuments accepts at most ${MAX_IDS} ids per call; got ${input.ids.length}. Split the batch.`,
    );
  }
  const documents = await deps.sanity.getDocuments(input.ids);
  enforceResultBytes(documents, "sanity.getDocuments");
  return { documents };
}

/** Batch-fetch documents by id, preserving order. */
export const getDocuments = task(
  { name: "sanity.getDocuments", retry: SANITY_RETRY },
  getDocumentsImpl,
);
