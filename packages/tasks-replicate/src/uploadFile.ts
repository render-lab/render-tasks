import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_NO_RETRY } from "./retry.js";
import type { UploadFileInput, UploadFileResult } from "./types.js";

/**
 * Raw implementation of replicate.uploadFile. Resolves a bounded MediaSource
 * (URL fetched under `maxSourceBytes`, or a validated ≤1 MiB data URI) and
 * uploads it via the Replicate files API, returning a URL-referenced FileDTO —
 * no binary crosses the boundary. Zero retries (REPLICATE_NO_RETRY): a retried
 * upload would create a second copy.
 */
export async function uploadFileImpl(
  ctx: TaskContext,
  input: UploadFileInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<UploadFileResult> {
  return { file: await deps.replicate.uploadFile(input) };
}

/** Upload a bounded media source to Replicate files. */
export const uploadFile = task(
  { name: "replicate.uploadFile", retry: REPLICATE_NO_RETRY },
  uploadFileImpl,
);
