import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { CreateFolderInput, DriveFile } from "./types.js";

/** Raw implementation of gdrive.createFolder. */
export async function createFolderImpl(
  ctx: TaskContext,
  input: CreateFolderInput,
  deps: DriveDeps = defaultDeps,
): Promise<DriveFile> {
  return deps.drive.createFolder(input.name, input.parentId);
}

/** Create a folder, optionally under a parent. */
export const createFolder = task(
  { name: "gdrive.createFolder", retry: GDRIVE_RETRY },
  createFolderImpl,
);
