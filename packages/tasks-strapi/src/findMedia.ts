import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_RETRY } from "./retry.js";
import type { FindMediaInput, MediaFile } from "./types.js";

/**
 * Raw implementation of strapi.findMedia. Lists Media Library files with optional
 * qs-style filters/sort/pagination. A read, so replay under STRAPI_RETRY is safe.
 */
export async function findMediaImpl(
  input: FindMediaInput,
  deps: StrapiDeps = defaultDeps,
): Promise<MediaFile[]> {
  return deps.strapi.findMedia(input);
}

/** strapi.findMedia — list Media Library files. */
export const findMedia = task(
  { name: "strapi.findMedia", retry: STRAPI_RETRY },
  findMediaImpl,
);
