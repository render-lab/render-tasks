import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { GetFileNodesInput, GetFileNodesResult } from "./types.js";

/** Raw implementation of figma.getFileNodes. */
export async function getFileNodesImpl(
  input: GetFileNodesInput,
  deps: FigmaDeps = defaultDeps,
): Promise<GetFileNodesResult> {
  return deps.figma.getFileNodes(input.fileKey, input.ids);
}

/** figma.getFileNodes — fetch specific nodes flattened to id/name/type. */
export const getFileNodes = task(
  { name: "figma.getFileNodes", retry: FIGMA_RETRY },
  getFileNodesImpl,
);
