import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { RestoreAssetsInput, RestoreAssetsResult } from "./types.js";

/**
 * Raw implementation of cloudinary.restoreAssets. Restores previously deleted
 * assets by id. Convergent — restoring an already-live asset is a no-op — so a
 * retry is safe.
 */
export async function restoreAssetsImpl(
  ctx: TaskContext,
  input: RestoreAssetsInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<RestoreAssetsResult> {
  if (input.assetIds.length === 0) {
    throw new Error("cloudinary.restoreAssets requires a non-empty assetIds list.");
  }
  return { assets: await deps.cloudinary.restoreAssets(input.assetIds) };
}

/** Restore soft-deleted assets by id. */
export const restoreAssets = task(
  { name: "cloudinary.restoreAssets", retry: CLOUDINARY_SAFE_RETRY },
  restoreAssetsImpl,
);
