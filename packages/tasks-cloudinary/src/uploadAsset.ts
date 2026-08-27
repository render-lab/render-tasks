import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { AssetResult, UploadAssetInput } from "./types.js";

/**
 * Raw implementation of cloudinary.uploadAsset. Find-or-create by the
 * deterministic `publicId`, so a retry converges on the same asset instead of
 * creating a duplicate.
 */
export async function uploadAssetImpl(
  ctx: TaskContext,
  input: UploadAssetInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<AssetResult> {
  if (!input.publicId) {
    throw new Error("cloudinary.uploadAsset requires a non-empty publicId.");
  }
  return { asset: await deps.cloudinary.ensureUpload(input) };
}

/** Convergent upload keyed by a deterministic public id. */
export const uploadAsset = task(
  { name: "cloudinary.uploadAsset", retry: CLOUDINARY_SAFE_RETRY },
  uploadAssetImpl,
);
