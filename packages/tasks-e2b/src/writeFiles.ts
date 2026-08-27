import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { validateByteLimit } from "@render-lab/tasks-core";
import { defaultDeps, type E2BDeps } from "./client.js";
import { E2B_NO_RETRY } from "./retry.js";
import type { WriteFilesInput, WriteFilesResult } from "./types.js";

/** Default aggregate decoded-byte cap for a single writeFiles call. */
const DEFAULT_MAX_TOTAL_BYTES = 1_048_576;
/** Absolute ceiling a caller-supplied `maxTotalBytes` is validated against. */
const MAX_TOTAL_BYTES_CEILING = 2_097_152;
/** Upper bound on the number of files in one call. */
const MAX_FILES = 100;

/** Decoded byte length of one file, with strict base64 round-trip validation. */
function decodedByteCount(path: string, encoding: "utf8" | "base64", content: string): number {
  if (encoding === "base64") {
    const buffer = Buffer.from(content, "base64");
    if (buffer.toString("base64") !== content) {
      throw new Error(`File ${path} is not canonical base64.`);
    }
    return buffer.byteLength;
  }
  return Buffer.byteLength(content);
}

/**
 * Raw implementation of e2b.writeFiles. Writes 1..100 files in one call, once
 * (E2B_NO_RETRY). It rejects duplicate paths, invalid base64, and an aggregate
 * decoded size above `maxTotalBytes` (default 1 MiB, capped at 2 MiB) *before*
 * delegating, so an oversize batch never reaches the sandbox.
 */
export async function writeFilesImpl(
  ctx: TaskContext,
  input: WriteFilesInput,
  deps: E2BDeps = defaultDeps,
): Promise<WriteFilesResult> {
  if (input.files.length < 1 || input.files.length > MAX_FILES) {
    throw new Error(
      `e2b.writeFiles accepts between 1 and ${MAX_FILES} files, received ${input.files.length}.`,
    );
  }

  const paths = input.files.map((file) => file.path);
  if (new Set(paths).size !== paths.length) {
    throw new Error("e2b.writeFiles rejects duplicate file paths in one call.");
  }

  const maxTotalBytes = validateByteLimit(
    input.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES,
    MAX_TOTAL_BYTES_CEILING,
  );
  let total = 0;
  for (const file of input.files) {
    total += decodedByteCount(file.path, file.encoding, file.content);
  }
  if (total > maxTotalBytes) {
    throw new Error(
      `e2b.writeFiles payload is ${total} bytes, above the maxTotalBytes limit of ${maxTotalBytes}. ` +
        `Split the write or stage large files individually.`,
    );
  }

  const files = await deps.e2b.writeFiles(input.sandboxId, input.files);
  return { sandboxId: input.sandboxId, files };
}

/** Write a bounded batch of files into a sandbox, once. */
export const writeFiles = task(
  { name: "e2b.writeFiles", retry: E2B_NO_RETRY },
  writeFilesImpl,
);
