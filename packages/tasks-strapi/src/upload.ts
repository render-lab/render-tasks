import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { MAX_BINARY_BYTES, assertByteLimit } from "@render-lab/tasks-core";
import { defaultDeps, type StrapiDeps } from "./client.js";
import { STRAPI_RETRY } from "./retry.js";
import type { MediaFile, UploadInput } from "./types.js";

/**
 * Raw implementation of strapi.upload. Decodes a base64 payload (bounded to the
 * 2 MB binary ceiling, ADR-0020) and uploads it to the Media Library, optionally
 * attaching it to an entry field. Returns the created media file(s). Strapi
 * assigns a fresh file id per upload, so a replay after a lost response could
 * create a duplicate file — dedupe downstream if that matters.
 */
export async function uploadImpl(
  ctx: TaskContext,
  input: UploadInput,
  deps: StrapiDeps = defaultDeps,
): Promise<MediaFile[]> {
  if (input.filename.trim() === "") {
    throw new Error("strapi.upload requires a filename.");
  }
  const bytes = Buffer.from(input.base64, "base64");
  assertByteLimit("strapi.upload content", bytes, MAX_BINARY_BYTES);
  return deps.strapi.upload(input);
}

/** Upload a file to the Media Library. */
export const upload = task({ name: "strapi.upload", retry: STRAPI_RETRY }, uploadImpl);
