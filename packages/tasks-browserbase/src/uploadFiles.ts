import { validateByteLimit, MAX_BINARY_BYTES } from "@render-lab/tasks-core";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_NO_RETRY } from "./retry.js";
import type { UploadFilesInput, UploadFilesResult } from "./types.js";

const DEFAULT_MAX_TOTAL_BYTES = 1_048_576;

/**
 * Strictly decode base64, rejecting non-base64 input. `Buffer.from(..,"base64")`
 * silently drops invalid characters, so we re-encode and compare (ignoring
 * padding) to catch a malformed payload before it reaches the vendor.
 */
function decodeBase64Strict(value: string, name: string): Buffer {
  const buf = Buffer.from(value, "base64");
  if (buf.toString("base64").replace(/=+$/, "") !== value.replace(/=+$/, "")) {
    throw new Error(`File ${name} has invalid base64 content.`);
  }
  return buf;
}

/**
 * Raw implementation of browserbase.uploadFiles. Validates base64 and caps the
 * aggregate decoded size before uploading, then reports per-file decoded byte
 * counts.
 */
export async function uploadFilesImpl(
  ctx: TaskContext,
  input: UploadFilesInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<UploadFilesResult> {
  if (input.files.length < 1) {
    throw new Error("uploadFiles requires at least one file.");
  }
  const maxTotalBytes = validateByteLimit(
    input.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES,
    MAX_BINARY_BYTES,
  );

  const files = input.files.map((file) => {
    const bytes = decodeBase64Strict(file.base64, file.name);
    return {
      name: file.name,
      contentType: file.contentType,
      byteCount: bytes.byteLength,
    };
  });

  const total = files.reduce((sum, file) => sum + file.byteCount, 0);
  if (total > maxTotalBytes) {
    throw new Error(
      `Uploads total ${total} decoded bytes, above the maxTotalBytes limit of ` +
        `${maxTotalBytes}. Upload fewer or smaller files.`,
    );
  }

  await deps.browserbase.uploadFiles(input);
  return { sessionId: input.sessionId, files };
}

/**
 * Stage files for the session's file chooser.
 *
 * Zero retries: an upload is a side effect with no find-or-create, so a replay
 * could double-upload.
 */
export const uploadFiles = task(
  { name: "browserbase.uploadFiles", retry: BROWSERBASE_NO_RETRY },
  uploadFilesImpl,
);
