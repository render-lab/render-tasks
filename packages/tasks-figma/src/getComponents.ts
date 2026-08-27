import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { FigmaComponent, GetComponentsInput } from "./types.js";

/** Raw implementation of figma.getComponents. */
export async function getComponentsImpl(
  ctx: TaskContext,
  input: GetComponentsInput,
  deps: FigmaDeps = defaultDeps,
): Promise<FigmaComponent[]> {
  return deps.figma.getComponents(input.fileKey);
}

/** List a file's published components. */
export const getComponents = task(
  { name: "figma.getComponents", retry: FIGMA_RETRY },
  getComponentsImpl,
);
