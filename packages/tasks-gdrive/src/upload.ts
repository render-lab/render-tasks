import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { UploadInput, UploadResult } from "./types.js";

/** Raw implementation of gdrive.upload. */
export async function uploadImpl(
  ctx: TaskContext,
  input: UploadInput,
  deps: DriveDeps = defaultDeps,
): Promise<UploadResult> {
  const file = await deps.drive.upload(
    input.name,
    input.content,
    input.mimeType ?? "text/plain",
    input.parentId,
  );
  return { fileId: file.id, webViewLink: file.webViewLink };
}

/** Create a file via multipart upload (defaults to text/plain). */
export const upload = task(
  { name: "gdrive.upload", retry: GDRIVE_RETRY },
  uploadImpl,
);
