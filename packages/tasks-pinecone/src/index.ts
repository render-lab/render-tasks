// @render-lab/tasks-pinecone — durable Pinecone tasks.
//
// Importing this module registers the pinecone.* tasks (provisionIndex,
// deleteIndex, createNamespace, listNamespaces, deleteNamespace, upsertVectors,
// fetchVectors, deleteVectors, search, startImport, awaitImport, cancelImport)
// with the Workflows TaskRegistry as a side effect. Pinecone has no webhook
// adapter: imports are polled via awaitImport, not delivered as signed events.

export * from "./types.js";
export {
  pineconeSdkPort,
  defaultDeps,
  toJson,
  type PineconePort,
  type PineconeDeps,
  type PineconeCreateClient,
  type PineconeSdk,
  type PineconeSdkPortOptions,
  type PineconeSdkDataIndex,
  type PineconeSdkIndexModel,
  type PineconeSdkImportModel,
  type PineconeSdkRecord,
  type PineconeSdkScoredRecord,
  type PineconeSdkQueryResponse,
  type PineconeSdkFetchResponse,
  type PineconeSdkNamespaceDescription,
  type PineconeSdkListNamespacesResponse,
} from "./client.js";
export {
  PINECONE_RETRY,
  PINECONE_NO_RETRY,
  PINECONE_PROVISION_RETRY,
  PINECONE_IMPORT_RETRY,
  classifyIndex,
  classifyImport,
} from "./retry.js";
export { provisionIndex, provisionIndexImpl } from "./provisionIndex.js";
export { deleteIndex, deleteIndexImpl } from "./deleteIndex.js";
export { createNamespace, createNamespaceImpl } from "./createNamespace.js";
export { listNamespaces, listNamespacesImpl } from "./listNamespaces.js";
export { deleteNamespace, deleteNamespaceImpl } from "./deleteNamespace.js";
export { upsertVectors, upsertVectorsImpl } from "./upsertVectors.js";
export { fetchVectors, fetchVectorsImpl } from "./fetchVectors.js";
export { deleteVectors, deleteVectorsImpl } from "./deleteVectors.js";
export { search, searchImpl } from "./search.js";
export { startImport, startImportImpl } from "./startImport.js";
export { awaitImport, awaitImportImpl } from "./awaitImport.js";
export { cancelImport, cancelImportImpl } from "./cancelImport.js";
