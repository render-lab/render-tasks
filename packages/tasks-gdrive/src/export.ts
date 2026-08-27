import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type DriveDeps } from "./client.js";
import { GDRIVE_RETRY } from "./retry.js";
import type { ExportInput, ExportResult } from "./types.js";

/** Raw implementation of gdrive.export. */
export async function exportFileImpl(
  ctx: TaskContext,
  input: ExportInput,
  deps: DriveDeps = defaultDeps,
): Promise<ExportResult> {
  const { content } = await deps.drive.export(input.fileId, input.mimeType);
  return { fileId: input.fileId, content };
}

/** Export a Doc/Sheet/Slide to a text MIME type. */
export const exportFile = task(
  { name: "gdrive.export", retry: GDRIVE_RETRY },
  exportFileImpl,
);
