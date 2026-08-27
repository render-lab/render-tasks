import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type CloudinaryDeps } from "./client.js";
import { CLOUDINARY_SAFE_RETRY } from "./retry.js";
import type { AddTagsInput, TagAssetsResult } from "./types.js";

/**
 * Raw implementation of cloudinary.addTags. Set-like and convergent: adding a
 * tag that is already present is a no-op, so a retry is safe.
 */
export async function addTagsImpl(
  ctx: TaskContext,
  input: AddTagsInput,
  deps: CloudinaryDeps = defaultDeps,
): Promise<TagAssetsResult> {
  if (input.publicIds.length === 0) {
    throw new Error("cloudinary.addTags requires a non-empty publicIds list.");
  }
  if (input.tags.length === 0) {
    throw new Error("cloudinary.addTags requires a non-empty tags list.");
  }
  await deps.cloudinary.addTags(input.publicIds, input.tags);
  return { publicIds: input.publicIds, tags: input.tags };
}

/** Add tags to a set of assets, convergently. */
export const addTags = task(
  { name: "cloudinary.addTags", retry: CLOUDINARY_SAFE_RETRY },
  addTagsImpl,
);
