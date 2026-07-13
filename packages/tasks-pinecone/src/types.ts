// Public JSON-serializable DTOs for the Pinecone task pack.
//
// No `@pinecone-database/pinecone` type ever appears in a task signature
// (ADR-0003): the client maps SDK objects into these plain shapes and back.
// `createdAt`/`finishedAt` cross the boundary as ISO-8601 strings (never a
// `Date`), and every list/search/fetch result is byte-bounded before it is
// returned so no payload silently blows past the Render Workflows 4 MB
// task-result cap. Callers cap an upsert at 1,000 vectors, a fetch at 1,000
// IDs, and search `topK` at 1,000.

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type PineconeMetric = "cosine" | "dotproduct" | "euclidean";
export type PineconeCloud = "aws" | "gcp" | "azure";
export type IndexStatus =
  | "Initializing"
  | "ScalingUp"
  | "ScalingDown"
  | "Ready"
  | "Terminating"
  | "Unknown";
export type ImportStatus =
  | "Pending"
  | "InProgress"
  | "Completed"
  | "Failed"
  | "Cancelled"
  | "Unknown";

export interface MetadataFieldSchema {
  filterable: true;
}
export interface MetadataSchema {
  fields: Record<string, MetadataFieldSchema>;
}
export interface ProvisionIndexInput {
  name: string;
  dimension: number;
  metric: PineconeMetric;
  cloud: PineconeCloud;
  region: string;
  deletionProtection?: "enabled" | "disabled";
  tags?: Record<string, string>;
}
export interface IndexDTO {
  name: string;
  host: string;
  dimension: number;
  metric: PineconeMetric;
  cloud: PineconeCloud | null;
  region: string | null;
  status: IndexStatus;
  ready: boolean;
}
export interface DeleteIndexInput {
  name: string;
}
export interface DeleteIndexResult {
  name: string;
  deleted: true;
}
export interface CreateNamespaceInput {
  indexName: string;
  name: string;
  schema?: MetadataSchema;
}
export interface NamespaceDTO {
  name: string;
  recordCount: number | null;
  schema: MetadataSchema | null;
}
export interface ListNamespacesInput {
  indexName: string;
  prefix?: string;
  limit?: number;
  paginationToken?: string;
}
export interface ListNamespacesResult {
  namespaces: NamespaceDTO[];
  nextPaginationToken: string | null;
  totalCount: number | null;
}
export interface DeleteNamespaceInput {
  indexName: string;
  name: string;
}
export interface DeleteNamespaceResult {
  indexName: string;
  name: string;
  deleted: true;
}
export interface SparseValues {
  indices: number[];
  values: number[];
}
export interface VectorDTO {
  id: string;
  values: number[];
  sparseValues?: SparseValues;
  metadata?: JsonObject;
}
export interface UpsertVectorsInput {
  indexName: string;
  namespace?: string;
  vectors: VectorDTO[];
}
export interface UpsertVectorsResult {
  upsertedCount: number;
}
export interface FetchVectorsInput {
  indexName: string;
  namespace?: string;
  ids: string[];
}
export interface FetchVectorsResult {
  namespace: string;
  vectors: Record<string, VectorDTO>;
}
export type DeleteVectorsInput =
  | { indexName: string; namespace?: string; ids: string[] }
  | { indexName: string; namespace?: string; deleteAll: true }
  | { indexName: string; namespace?: string; filter: JsonObject };
export interface DeleteVectorsResult {
  deleted: true;
}
export type SearchInput =
  | {
      indexName: string;
      namespace?: string;
      vector: number[];
      topK: number;
      filter?: JsonObject;
      includeValues?: boolean;
      includeMetadata?: boolean;
    }
  | {
      indexName: string;
      namespace?: string;
      id: string;
      topK: number;
      filter?: JsonObject;
      includeValues?: boolean;
      includeMetadata?: boolean;
    };
export interface SearchMatchDTO {
  id: string;
  score: number;
  values?: number[];
  metadata?: JsonObject;
}
export interface SearchResult {
  namespace: string;
  matches: SearchMatchDTO[];
}
export interface StartImportInput {
  indexName: string;
  uri: string;
  errorMode?: "abort" | "continue";
  integration?: string;
}
export interface ImportDTO {
  id: string;
  uri: string;
  status: ImportStatus;
  createdAt: string | null;
  finishedAt: string | null;
  percentComplete: number | null;
  error: string | null;
}
export interface AwaitImportInput {
  indexName: string;
  importId: string;
}
export interface CancelImportInput {
  indexName: string;
  importId: string;
}
export interface CancelImportResult {
  indexName: string;
  importId: string;
  cancelled: true;
}
