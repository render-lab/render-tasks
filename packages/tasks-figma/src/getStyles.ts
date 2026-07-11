import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { FigmaStyle, GetStylesInput } from "./types.js";

/** Raw implementation of figma.getStyles. */
export async function getStylesImpl(
  input: GetStylesInput,
  deps: FigmaDeps = defaultDeps,
): Promise<FigmaStyle[]> {
  return deps.figma.getStyles(input.fileKey);
}

/** figma.getStyles — list a file's published styles. */
export const getStyles = task(
  { name: "figma.getStyles", retry: FIGMA_RETRY },
  getStylesImpl,
);
