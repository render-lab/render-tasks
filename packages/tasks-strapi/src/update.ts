import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_RETRY } from "./retry.js";
import type { UpdateInput, WriteResult } from "./types.js";

/**
 * Raw implementation of strapi.update. Partially updates a document by its stable
 * `documentId`. Applying the same field values again yields the same document, so
 * replay under STRAPI_RETRY converges.
 */
export async function updateImpl(
  ctx: TaskContext,
  input: UpdateInput,
  deps: StrapiDeps = defaultDeps,
): Promise<WriteResult> {
  if (input.documentId.trim() === "") {
    throw new Error("strapi.update requires a nonempty documentId.");
  }
  return deps.strapi.update(input);
}

/** Partially update a document by documentId. */
export const update = task({ name: "strapi.update", retry: STRAPI_RETRY }, updateImpl);
