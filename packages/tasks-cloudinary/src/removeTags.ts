import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { RemoveTagsInput, TagAssetsResult } from "./types.js";

/**
 * Raw implementation of cloudinary.removeTags. Set-like and convergent:
 * removing a tag that is already absent is a no-op, so a retry is safe.
 */
export async function removeTagsImpl(
  ctx: TaskContext,
  input: RemoveTagsInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<TagAssetsResult> {
  if (input.publicIds.length === 0) {
    throw new Error("cloudinary.removeTags requires a non-empty publicIds list.");
  }
  if (input.tags.length === 0) {
    throw new Error("cloudinary.removeTags requires a non-empty tags list.");
  }
  await deps.cloudinary.removeTags(input.publicIds, input.tags);
  return { publicIds: input.publicIds, tags: input.tags };
}

/** Remove tags from a set of assets, convergently. */
export const removeTags = task(
  { name: "cloudinary.removeTags", retry: CLOUDINARY_SAFE_RETRY },
  removeTagsImpl,
);
