import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { DeleteInput, DeleteResult } from "./types.js";

/** Raw implementation of gdrive.delete. */
export async function deleteFileImpl(
  ctx: TaskContext,
  input: DeleteInput,
  deps: DriveDeps = defaultDeps,
): Promise<DeleteResult> {
  return deps.drive.delete(input.fileId);
}

/** Permanently delete a file by id. */
export const deleteFile = task(
  { name: "gdrive.delete", retry: GDRIVE_RETRY },
  deleteFileImpl,
);
