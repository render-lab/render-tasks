import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { MAX_BINARY_BYTES, assertByteLimit } from "@render-lab/tasks-core";
import { defaultDeps, type SanityDeps } from "./client.js";
import { SANITY_RETRY } from "./retry.js";
import type { AssetDTO, UploadAssetInput } from "./types.js";

/**
 * Raw implementation of sanity.uploadAsset. Decodes a base64 payload (bounded to
 * the 2 MB binary ceiling, ADR-0020) and uploads it to the image or file asset
 * pipeline. Sanity dedupes identical content by hash, so re-uploading the same
 * bytes returns the same asset — replay under SANITY_RETRY converges.
 */
export async function uploadAssetImpl(
  ctx: TaskContext,
  input: UploadAssetInput,
  deps: SanityDeps = defaultDeps,
): Promise<AssetDTO> {
  const data = Buffer.from(input.base64, "base64");
  assertByteLimit("sanity.uploadAsset content", data, MAX_BINARY_BYTES);
  return deps.sanity.uploadAsset(input.assetType, data, input.contentType, input.filename);
}

/** Upload an image or file to the Content Lake. */
export const uploadAsset = task(
  { name: "sanity.uploadAsset", retry: SANITY_RETRY },
  uploadAssetImpl,
);
