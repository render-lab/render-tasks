// @render-lab/tasks-contentful — durable Contentful tasks.
//
// Importing this module registers contentful.getEntries, contentful.getEntry,
// contentful.createEntry, contentful.updateEntry, contentful.publishEntry,
// contentful.unpublishEntry, contentful.deleteEntry, contentful.getAssets,
// contentful.createAsset, contentful.publishAsset, and contentful.getContentTypes
// with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  fetchPort,
  defaultDeps,
  toJson,
  encodeQuery,
  enforceResultBytes,
  type ContentfulPort,
  type ContentfulDeps,
  type ContentfulFetchPortOptions,
  type FetchLike,
} from "./client.js";
export { CONTENTFUL_RETRY, CONTENTFUL_NO_RETRY } from "./retry.js";
export { getEntries, getEntriesImpl } from "./getEntries.js";
export { getEntry, getEntryImpl } from "./getEntry.js";
export { createEntry, createEntryImpl } from "./createEntry.js";
export { updateEntry, updateEntryImpl } from "./updateEntry.js";
export { publishEntry, publishEntryImpl } from "./publishEntry.js";
export { unpublishEntry, unpublishEntryImpl } from "./unpublishEntry.js";
export { deleteEntry, deleteEntryImpl, type DeleteEntryResult } from "./deleteEntry.js";
export { getAssets, getAssetsImpl } from "./getAssets.js";
export { createAsset, createAssetImpl } from "./createAsset.js";
export { publishAsset, publishAssetImpl } from "./publishAsset.js";
export { getContentTypes, getContentTypesImpl } from "./getContentTypes.js";
