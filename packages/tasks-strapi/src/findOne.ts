import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_RETRY } from "./retry.js";
import type { FindOneInput, FindOneResult } from "./types.js";

/**
 * Raw implementation of strapi.findOne. Fetches one document by its stable
 * `documentId`; `data` is null when absent. A read, so replay under STRAPI_RETRY
 * is safe.
 */
export async function findOneImpl(
  input: FindOneInput,
  deps: StrapiDeps = defaultDeps,
): Promise<FindOneResult> {
  if (input.documentId.trim() === "") {
    throw new Error("strapi.findOne requires a nonempty documentId.");
  }
  return deps.strapi.findOne(input);
}

/** strapi.findOne — fetch a single document by documentId. */
export const findOne = task({ name: "strapi.findOne", retry: STRAPI_RETRY }, findOneImpl);
