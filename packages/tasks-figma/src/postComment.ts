import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { FigmaComment, PostCommentInput } from "./types.js";

/** Raw implementation of figma.postComment. */
export async function postCommentImpl(
  input: PostCommentInput,
  deps: FigmaDeps = defaultDeps,
): Promise<FigmaComment> {
  return deps.figma.postComment(input.fileKey, input.message, input.clientMeta);
}

/** figma.postComment — post a comment back into a file. */
export const postComment = task(
  { name: "figma.postComment", retry: FIGMA_RETRY },
  postCommentImpl,
);
