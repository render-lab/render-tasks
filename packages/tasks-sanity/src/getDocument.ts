import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { GetDocumentInput, SanityDocument } from "./types.js";

/** Raw implementation of sanity.getDocument. Returns null when the document is absent. */
export async function getDocumentImpl(
  input: GetDocumentInput,
  deps: SanityDeps = defaultDeps,
): Promise<SanityDocument | null> {
  return deps.sanity.getDocument(input.id);
}

/** sanity.getDocument — fetch a single document by `_id`. */
export const getDocument = task(
  { name: "sanity.getDocument", retry: SANITY_RETRY },
  getDocumentImpl,
);
