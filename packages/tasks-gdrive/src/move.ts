import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { DriveFile, MoveInput } from "./types.js";

/** Raw implementation of gdrive.move. */
export async function moveImpl(
  input: MoveInput,
  deps: DriveDeps = defaultDeps,
): Promise<DriveFile> {
  return deps.drive.move(input.fileId, input.addParents, input.removeParents);
}

/** gdrive.move — move a file between folders via addParents/removeParents. */
export const move = task(
  { name: "gdrive.move", retry: GDRIVE_RETRY },
  moveImpl,
);
