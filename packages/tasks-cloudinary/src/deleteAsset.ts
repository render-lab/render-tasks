import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { DeleteAssetInput, DeleteAssetResult } from "./types.js";

/**
 * Raw implementation of cloudinary.deleteAsset. The port normalizes a missing
 * asset to success, so a repeated delete converges on `{ deleted: true }`.
 */
export async function deleteAssetImpl(
  input: DeleteAssetInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<DeleteAssetResult> {
  await deps.cloudinary.deleteAsset(input);
  return { publicId: input.publicId, deleted: true };
}

/** cloudinary.deleteAsset — delete an asset; missing is treated as success. */
export const deleteAsset = task(
  { name: "cloudinary.deleteAsset", retry: CLOUDINARY_SAFE_RETRY },
  deleteAssetImpl,
);
