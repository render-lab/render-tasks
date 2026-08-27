import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { AssetResult, UpdateAssetInput } from "./types.js";

/**
 * Raw implementation of cloudinary.updateAsset. An absolute update of tags,
 * context, and moderation status — convergent, so retrying is safe.
 */
export async function updateAssetImpl(
  ctx: TaskContext,
  input: UpdateAssetInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<AssetResult> {
  return { asset: await deps.cloudinary.updateAsset(input) };
}

/** Absolute update of asset metadata. */
export const updateAsset = task(
  { name: "cloudinary.updateAsset", retry: CLOUDINARY_SAFE_RETRY },
  updateAssetImpl,
);
