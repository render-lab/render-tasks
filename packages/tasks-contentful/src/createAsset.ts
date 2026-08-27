import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ContentfulDeps } from "./client.js";
import { CONTENTFUL_NO_RETRY } from "./retry.js";
import type { AssetDTO, CreateAssetInput } from "./types.js";

/**
 * Raw implementation of contentful.createAsset. Creates an asset from locale-keyed
 * fields (each `file` entry gives Contentful a URL to pull the bytes from), then
 * triggers processing for each locale and returns the asset at its post-process
 * version. Registered with CONTENTFUL_NO_RETRY: create + version-based process are
 * not replay-safe (ADR-0018). Processing itself completes asynchronously on
 * Contentful's side; publish once the file URL is populated.
 */
export async function createAssetImpl(
  ctx: TaskContext,
  input: CreateAssetInput,
  deps: ContentfulDeps = defaultDeps,
): Promise<AssetDTO> {
  const file = input.fields.file;
  if (file === undefined || file === null || typeof file !== "object" || Array.isArray(file)) {
    throw new Error(
      "contentful.createAsset requires `fields.file` to be a locale-keyed object " +
        "(each locale: { contentType, fileName, upload }).",
    );
  }
  return deps.contentful.createAsset(input);
}

/** Create and process an asset (Management API). */
export const createAsset = task(
  { name: "contentful.createAsset", retry: CONTENTFUL_NO_RETRY },
  createAssetImpl,
);
