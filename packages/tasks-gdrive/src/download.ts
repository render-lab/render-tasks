import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { DownloadInput, DownloadResult } from "./types.js";

/** Raw implementation of gdrive.download. */
export async function downloadImpl(
  ctx: TaskContext,
  input: DownloadInput,
  deps: DriveDeps = defaultDeps,
): Promise<DownloadResult> {
  const { content } = await deps.drive.download(input.fileId);
  return { fileId: input.fileId, content };
}

/** Download a file's raw bytes as text (alt=media). */
export const download = task(
  { name: "gdrive.download", retry: GDRIVE_RETRY },
  downloadImpl,
);
