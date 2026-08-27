import { boundedBinary } from "@render-lab/tasks-core";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type BrowserbaseDeps } from "./client.js";
import { BROWSERBASE_READ_RETRY } from "./retry.js";
import type { GetDownloadInput, GetDownloadResult } from "./types.js";

const DEFAULT_MAX_BYTES = 1_048_576;

/**
 * Raw implementation of browserbase.getDownload. Reads metadata first and
 * rejects an oversized download before fetching its bytes, so a large file
 * never streams into memory only to be rejected at the boundary.
 */
export async function getDownloadImpl(
  ctx: TaskContext,
  input: GetDownloadInput,
  deps: BrowserbaseDeps = defaultDeps,
): Promise<GetDownloadResult> {
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;
  const meta = await deps.browserbase.getDownloadMetadata(input.downloadId);
  if (meta.byteCount > maxBytes) {
    throw new Error(
      `Download ${meta.filename} is ${meta.byteCount} bytes, above the maxBytes ` +
        `limit of ${maxBytes}. Narrow the request or retrieve it from the ` +
        `Browserbase-managed download URL directly.`,
    );
  }

  const bytes = await deps.browserbase.getDownloadContent(input.downloadId);
  return {
    ...meta,
    content: boundedBinary(bytes, meta.contentType, maxBytes),
  };
}

/** Fetch one bounded download by id. */
export const getDownload = task(
  { name: "browserbase.getDownload", retry: BROWSERBASE_READ_RETRY },
  getDownloadImpl,
);
