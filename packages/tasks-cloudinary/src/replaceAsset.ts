import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_NO_RETRY } from "./retry.js";
import type { AssetResult, ReplaceAssetInput } from "./types.js";

/**
 * Raw implementation of cloudinary.replaceAsset. Overwrites the asset at the
 * given `publicId` unconditionally — this is intentionally destructive, so it
 * never uses find-or-create behavior.
 */
export async function replaceAssetImpl(
  ctx: TaskContext,
  input: ReplaceAssetInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<AssetResult> {
  if (!input.publicId) {
    throw new Error("cloudinary.replaceAsset requires a non-empty publicId.");
  }
  return { asset: await deps.cloudinary.replaceAsset(input) };
}

/** Destructive overwrite of an existing public id. */
export const replaceAsset = task(
  { name: "cloudinary.replaceAsset", retry: CLOUDINARY_NO_RETRY },
  replaceAssetImpl,
);
