import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_RETRY } from "./retry.js";
import type { AssetCollection, GetAssetsInput } from "./types.js";

/**
 * Raw implementation of contentful.getAssets. Queries published assets via the
 * Delivery API (byte-bounded). A read, so replay under CONTENTFUL_RETRY is safe.
 */
export async function getAssetsImpl(
  input: GetAssetsInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<AssetCollection> {
  return deps.contentful.getAssets(input.query ?? {});
}

/** contentful.getAssets — query published assets (Delivery API). */
export const getAssets = task(
  { name: "contentful.getAssets", retry: CONTENTFUL_RETRY },
  getAssetsImpl,
);
