import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ReplicateDeps } from "./client.js";
import { REPLICATE_READ_RETRY } from "./retry.js";
import type { DeleteFileInput, DeleteFileResult } from "./types.js";

/**
 * Raw implementation of replicate.deleteFile. Convergent delete: the port
 * normalizes an already-deleted / missing file to success, so a retried delete
 * returns `{ fileId, deleted: true }` rather than failing.
 * Transient-retryable (REPLICATE_READ_RETRY).
 */
export async function deleteFileImpl(
  ctx: TaskContext,
  input: DeleteFileInput,
  deps: ReplicateDeps = defaultDeps,
): Promise<DeleteFileResult> {
  await deps.replicate.deleteFile(input.fileId);
  return { fileId: input.fileId, deleted: true };
}

/** Delete an uploaded file (idempotent). */
export const deleteFile = task(
  { name: "replicate.deleteFile", retry: REPLICATE_READ_RETRY },
  deleteFileImpl,
);
