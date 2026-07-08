import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { FigmaComment, ListCommentsInput } from "./types.js";

/** Raw implementation of figma.listComments. */
export async function listCommentsImpl(
  input: ListCommentsInput,
  deps: FigmaDeps = defaultDeps,
): Promise<FigmaComment[]> {
  return deps.figma.listComments(input.fileKey);
}

/** figma.listComments — list the comments on a file. */
export const listComments = task(
  { name: "figma.listComments", retry: FIGMA_RETRY },
  listCommentsImpl,
);
