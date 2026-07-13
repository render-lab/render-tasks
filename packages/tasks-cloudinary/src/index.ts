// @render-lab/tasks-cloudinary — durable Cloudinary asset lifecycle tasks.
//
// Importing this module registers the cloudinary.* tasks (uploadAsset,
// uploadLargeAsset, replaceAsset, getAsset, searchAssets, updateAsset,
// renameAsset, deleteAsset, restoreAssets, generateDerivatives, addTags,
// removeTags) with the Workflows TaskRegistry as a side effect. The
// `./webhooks` subpath is registration-free and is NOT re-exported here
// (ADR-0017).

export * from "./types.js";
export {
  cloudinarySdkPort,
  defaultDeps,
  toAssetDTO,
  type CloudinaryPort,
  type CloudinaryDeps,
  type CloudinarySdk,
  type CloudinarySdkPortOptions,
  type CloudinaryUploadStream,
  type CloudinarySearchBuilder,
  type MediaBody,
  type MediaBodyReader,
  type MediaFetch,
} from "./client.js";
export { CLOUDINARY_SAFE_RETRY, CLOUDINARY_NO_RETRY } from "./retry.js";
export { uploadAsset, uploadAssetImpl } from "./uploadAsset.js";
export { uploadLargeAsset, uploadLargeAssetImpl } from "./uploadLargeAsset.js";
export { replaceAsset, replaceAssetImpl } from "./replaceAsset.js";
export { getAsset, getAssetImpl } from "./getAsset.js";
export { searchAssets, searchAssetsImpl } from "./searchAssets.js";
export { updateAsset, updateAssetImpl } from "./updateAsset.js";
export { renameAsset, renameAssetImpl } from "./renameAsset.js";
export { deleteAsset, deleteAssetImpl } from "./deleteAsset.js";
export { restoreAssets, restoreAssetsImpl } from "./restoreAssets.js";
export {
  generateDerivatives,
  generateDerivativesImpl,
} from "./generateDerivatives.js";
export { addTags, addTagsImpl } from "./addTags.js";
export { removeTags, removeTagsImpl } from "./removeTags.js";
