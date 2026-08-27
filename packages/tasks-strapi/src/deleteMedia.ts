import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_RETRY } from "./retry.js";
import type { DeleteMediaInput, MediaFile } from "./types.js";

/**
 * Raw implementation of strapi.deleteMedia. Removes a Media Library file by its
 * numeric id and returns the deleted file. A repeat delete of an already-removed
 * file 404s, which the durable retry surfaces once — treat missing as done.
 */
export async function deleteMediaImpl(
  ctx: TaskContext,
  input: DeleteMediaInput,
  deps: StrapiDeps = defaultDeps,
): Promise<MediaFile> {
  return deps.strapi.deleteMedia(input.id);
}

/** Delete a Media Library file by id. */
export const deleteMedia = task(
  { name: "strapi.deleteMedia", retry: STRAPI_RETRY },
  deleteMediaImpl,
);
