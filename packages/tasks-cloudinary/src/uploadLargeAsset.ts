import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { AssetResult, UploadLargeAssetInput } from "./types.js";

/**
 * Raw implementation of cloudinary.uploadLargeAsset. Chunked, convergent upload
 * keyed by the deterministic `publicId` (find-or-create), so a retry never
 * duplicates the asset.
 */
export async function uploadLargeAssetImpl(
  ctx: TaskContext,
  input: UploadLargeAssetInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<AssetResult> {
  if (!input.publicId) {
    throw new Error("cloudinary.uploadLargeAsset requires a non-empty publicId.");
  }
  return { asset: await deps.cloudinary.ensureLargeUpload(input) };
}

/** Chunked convergent upload for large media. */
export const uploadLargeAsset = task(
  { name: "cloudinary.uploadLargeAsset", retry: CLOUDINARY_SAFE_RETRY },
  uploadLargeAssetImpl,
);
