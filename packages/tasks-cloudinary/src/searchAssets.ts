import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { SearchAssetsInput, SearchAssetsResult } from "./types.js";

/**
 * Raw implementation of cloudinary.searchAssets — a paginated read. The port
 * returns the assets, a `nextCursor` (or null), and a total count.
 */
export async function searchAssetsImpl(
  ctx: TaskContext,
  input: SearchAssetsInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<SearchAssetsResult> {
  return deps.cloudinary.searchAssets(input);
}

/** Search the asset library with pagination. */
export const searchAssets = task(
  { name: "cloudinary.searchAssets", retry: CLOUDINARY_SAFE_RETRY },
  searchAssetsImpl,
);
