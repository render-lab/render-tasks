import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { CopyInput, DriveFile } from "./types.js";

/** Raw implementation of gdrive.copy. */
export async function copyImpl(
  ctx: TaskContext,
  input: CopyInput,
  deps: DriveDeps = defaultDeps,
): Promise<DriveFile> {
  return deps.drive.copy(input.fileId, input.name);
}

/** Duplicate a file, optionally renaming the copy. */
export const copy = task(
  { name: "gdrive.copy", retry: GDRIVE_RETRY },
  copyImpl,
);
