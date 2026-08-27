import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { DriveFile, GetFileInput } from "./types.js";

/** Raw implementation of gdrive.getFile. */
export async function getFileImpl(
  ctx: TaskContext,
  input: GetFileInput,
  deps: DriveDeps = defaultDeps,
): Promise<DriveFile> {
  return deps.drive.getFile(input.fileId);
}

/** Fetch a single file's metadata by id. */
export const getFile = task(
  { name: "gdrive.getFile", retry: GDRIVE_RETRY },
  getFileImpl,
);
