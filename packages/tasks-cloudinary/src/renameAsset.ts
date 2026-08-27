import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { RenameAssetInput, RenameAssetResult } from "./types.js";

/**
 * Raw implementation of cloudinary.renameAsset. Convergent: if the source is
 * already gone but the destination exists, the port treats it as an
 * already-renamed success, so a retry is safe.
 */
export async function renameAssetImpl(
  ctx: TaskContext,
  input: RenameAssetInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<RenameAssetResult> {
  return { asset: await deps.cloudinary.renameAsset(input) };
}

/** Move an asset to a new public id, convergently. */
export const renameAsset = task(
  { name: "cloudinary.renameAsset", retry: CLOUDINARY_SAFE_RETRY },
  renameAssetImpl,
);
