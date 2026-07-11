// @render-lab/tasks-figma — durable Figma tasks.
//
// Importing this module registers figma.getFile, figma.exportFrame,
// figma.listComments, figma.postComment, figma.getFileNodes,
// figma.getComponents, figma.getStyles, and figma.getVersions with the
// Workflows TaskRegistry as a side effect.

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
export { postComment, postCommentImpl } from "./postComment.js";
export { getFileNodes, getFileNodesImpl } from "./getFileNodes.js";
export { getComponents, getComponentsImpl } from "./getComponents.js";
export { getStyles, getStylesImpl } from "./getStyles.js";
export { getVersions, getVersionsImpl } from "./getVersions.js";
