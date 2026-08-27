import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { FigmaComment, ListCommentsInput } from "./types.js";

/** Raw implementation of figma.listComments. */
export async function listCommentsImpl(
  ctx: TaskContext,
  input: ListCommentsInput,
  deps: FigmaDeps = defaultDeps,
): Promise<FigmaComment[]> {
  return deps.figma.listComments(input.fileKey);
}

/** List the comments on a file. */
export const listComments = task(
  { name: "figma.listComments", retry: FIGMA_RETRY },
  listCommentsImpl,
);
