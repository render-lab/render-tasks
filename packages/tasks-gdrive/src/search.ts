import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { DriveFile, SearchInput } from "./types.js";

/** Raw implementation of gdrive.search. */
export async function searchImpl(
  ctx: TaskContext,
  input: SearchInput,
  deps: DriveDeps = defaultDeps,
): Promise<DriveFile[]> {
  return deps.drive.search(input.query, input.limit);
}

/** Find files with a Drive query string. */
export const search = task(
  { name: "gdrive.search", retry: GDRIVE_RETRY },
  searchImpl,
);
