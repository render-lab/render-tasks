// @render-lab/tasks-sanity — durable Sanity tasks.
//
// Importing this module registers sanity.query, sanity.getDocument,
// sanity.getDocuments, sanity.createDocument, sanity.patchDocument,
// sanity.deleteDocument, sanity.deleteByQuery, sanity.mutate,
// sanity.uploadAsset, and sanity.deleteAsset with the Workflows TaskRegistry
// as a side effect.

export * from "./types.js";
export {
  sanitySdkPort,
  defaultDeps,
  toJson,
  enforceResultBytes,
  type SanityPort,
  type SanityDeps,
  type SanityCreateClient,
  type SanityPortOptions,
} from "./client.js";
export { SANITY_RETRY, SANITY_NO_RETRY } from "./retry.js";
export { query, queryImpl } from "./query.js";
export { getDocument, getDocumentImpl } from "./getDocument.js";
export { getDocuments, getDocumentsImpl } from "./getDocuments.js";
export { createDocument, createDocumentImpl } from "./createDocument.js";
export { patchDocument, patchDocumentImpl } from "./patchDocument.js";
export { deleteDocument, deleteDocumentImpl } from "./deleteDocument.js";
export { deleteByQuery, deleteByQueryImpl } from "./deleteByQuery.js";
export { mutate, mutateImpl } from "./mutate.js";
export { uploadAsset, uploadAssetImpl } from "./uploadAsset.js";
export { deleteAsset, deleteAssetImpl } from "./deleteAsset.js";
