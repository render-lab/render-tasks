import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { DeleteInput, DeleteResult } from "./types.js";

/** Raw implementation of gdrive.delete. */
export async function deleteFileImpl(
  input: DeleteInput,
  deps: DriveDeps = defaultDeps,
): Promise<DeleteResult> {
  return deps.drive.delete(input.fileId);
}

/** gdrive.delete — permanently delete a file by id. */
export const deleteFile = task(
  { name: "gdrive.delete", retry: GDRIVE_RETRY },
  deleteFileImpl,
);
