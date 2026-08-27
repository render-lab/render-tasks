import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { FigmaFile, GetFileInput } from "./types.js";

/** Raw implementation of figma.getFile. */
export async function getFileImpl(
  ctx: TaskContext,
  input: GetFileInput,
  deps: FigmaDeps = defaultDeps,
): Promise<FigmaFile> {
  return deps.figma.getFile(input.fileKey);
}

/** Fetch a file's metadata by key. */
export const getFile = task(
  { name: "figma.getFile", retry: FIGMA_RETRY },
  getFileImpl,
);
