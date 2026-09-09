import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type FigmaDeps } from "./client.js";
import { FIGMA_RETRY } from "./retry.js";
import type { ExportFrameInput, ExportFrameResult } from "./types.js";

/** Raw implementation of figma.exportFrame. Applies png/scale=1 defaults. */
export async function exportFrameImpl(
  ctx: TaskContext,
  input: ExportFrameInput,
  deps: FigmaDeps = defaultDeps,
): Promise<ExportFrameResult> {
  const format = input.format ?? "png";
  const scale = input.scale ?? 1;
  const { url } = await deps.figma.exportImage(
    input.fileKey,
    input.nodeId,
    format,
    scale,
  );
  return { nodeId: input.nodeId, url, format };
}

/** Render a node to an image URL, using PNG at scale 1 by default. */
export const exportFrame = task(
  { name: "figma.exportFrame", retry: FIGMA_RETRY },
  exportFrameImpl,
);
