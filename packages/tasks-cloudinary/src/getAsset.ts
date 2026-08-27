import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { AssetResult, GetAssetInput } from "./types.js";

/** Raw implementation of cloudinary.getAsset — a thin read delegation. */
export async function getAssetImpl(
  ctx: TaskContext,
  input: GetAssetInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<AssetResult> {
  return { asset: await deps.cloudinary.getAsset(input) };
}

/** Fetch one asset's metadata by public id. */
export const getAsset = task(
  { name: "cloudinary.getAsset", retry: CLOUDINARY_SAFE_RETRY },
  getAssetImpl,
);
