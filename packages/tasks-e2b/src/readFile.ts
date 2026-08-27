import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  MAX_BINARY_BYTES,
  MAX_TEXT_BYTES,
  validateByteLimit,
} from "@render-lab/tasks-core";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_READ_RETRY } from "./retry.js";
import type { ReadFileInput, ReadFileResult } from "./types.js";

/** Default read cap; a file above this fails rather than returning a partial. */
const DEFAULT_MAX_BYTES = 262_144;

/**
 * Raw implementation of e2b.readFile. Checks the file size first and rejects
 * anything above `maxBytes` *before* reading, so a read is all-or-nothing —
 * `truncated` is always false, because a partial file is a corrupt file. Reads
 * default to UTF-8; base64 returns the raw bytes encoded for JSON transport.
 */
export async function readFileImpl(
  ctx: TaskContext,
  input: ReadFileInput,
  deps: E2BDeps = defaultDeps,
): Promise<ReadFileResult> {
  const encoding = input.encoding ?? "utf8";
  const ceiling = encoding === "base64" ? MAX_BINARY_BYTES : MAX_TEXT_BYTES;
  const maxBytes = validateByteLimit(input.maxBytes ?? DEFAULT_MAX_BYTES, ceiling);

  const info = await deps.e2b.readFileInfo(input.sandboxId, input.path);
  if (info.size > maxBytes) {
    throw new Error(
      `File ${input.path} is ${info.size} bytes, above the maxBytes limit of ${maxBytes}. ` +
        `Narrow the read, or copy it to an external destination and return a reference.`,
    );
  }

  const content = await deps.e2b.readFile(input.sandboxId, input.path, encoding);
  return {
    sandboxId: input.sandboxId,
    path: input.path,
    encoding,
    content,
    byteCount: info.size,
    returnedBytes: info.size,
    maxBytes,
    truncated: false,
  };
}

/** Read a size-checked sandbox file as UTF-8 or base64. */
export const readFile = task(
  { name: "e2b.readFile", retry: E2B_READ_RETRY },
  readFileImpl,
);
