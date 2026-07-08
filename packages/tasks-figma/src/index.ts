// @render-lab/tasks-figma — durable Figma tasks.
//
// Importing this module registers figma.getFile, figma.exportFrame, and
// figma.listComments with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  figmaFetchPort,
  toFigmaFile,
  toFigmaComment,
  defaultDeps,
  type FigmaPort,
  type FigmaDeps,
  type FetchLike,
} from "./client.js";
export { FIGMA_RETRY } from "./retry.js";
export { getFile, getFileImpl } from "./getFile.js";
export { exportFrame, exportFrameImpl } from "./exportFrame.js";
export { listComments, listCommentsImpl } from "./listComments.js";
