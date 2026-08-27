import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { FigmaVersion, GetVersionsInput } from "./types.js";

/** Raw implementation of figma.getVersions. */
export async function getVersionsImpl(
  ctx: TaskContext,
  input: GetVersionsInput,
  deps: FigmaDeps = defaultDeps,
): Promise<FigmaVersion[]> {
  return deps.figma.getVersions(input.fileKey);
}

/** List a file's saved version history. */
export const getVersions = task(
  { name: "figma.getVersions", retry: FIGMA_RETRY },
  getVersionsImpl,
);
