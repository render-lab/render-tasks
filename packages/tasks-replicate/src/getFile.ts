import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_READ_RETRY } from "./retry.js";
import type { GetFileInput, GetFileResult } from "./types.js";

/**
 * Raw implementation of replicate.getFile. A single read of a file's metadata
 * and current download URL; transient-retryable (REPLICATE_READ_RETRY).
 */
export async function getFileImpl(
  ctx: TaskContext,
  input: GetFileInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<GetFileResult> {
  return { file: await deps.replicate.getFile(input.fileId) };
}

/** Read a file's metadata and download URL. */
export const getFile = task(
  { name: "replicate.getFile", retry: REPLICATE_READ_RETRY },
  getFileImpl,
);
