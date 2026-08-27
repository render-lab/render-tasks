import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { ShareInput, ShareResult } from "./types.js";

/** Raw implementation of gdrive.share. */
export async function shareImpl(
  ctx: TaskContext,
  input: ShareInput,
  deps: DriveDeps = defaultDeps,
): Promise<ShareResult> {
  return deps.drive.share(
    input.fileId,
    input.role,
    input.type,
    input.emailAddress,
  );
}

/** Grant a permission on a file (essential for hand-off). */
export const share = task(
  { name: "gdrive.share", retry: GDRIVE_RETRY },
  shareImpl,
);
