// Public JSON-serializable DTOs for the Sanity task pack.
//
// No `@sanity/client` type ever appears in a task signature (ADR-0003): the
// client maps SDK objects into these plain shapes and back. Documents are
// arbitrary user-defined content, so they cross the boundary as open JSON
// objects keyed by field name (always carrying at least `_id` and `_type`).
// Query and multi-get results are byte-bounded before they are returned so no
// payload silently blows past the Render Workflows 4 MB task-result cap.

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** A Sanity document — an open JSON object; system fields are `_`-prefixed. */
export interface SanityDocument extends JsonObject {
  _id: string;
  _type: string;
}

export interface QueryInput {
  /** A GROQ query string. */
  query: string;
  /** Named parameters referenced by the query (`$name`). */
  params?: JsonObject;
}

export interface QueryResult {
  /** The query result — any JSON value (commonly an array of documents). */
  result: JsonValue;
}

export interface GetDocumentInput {
  id: string;
}

export interface GetDocumentsInput {
  ids: string[];
}

export interface GetDocumentsResult {
  /** One entry per requested id, in order; `null` where the document is absent. */
  documents: (SanityDocument | null)[];
}

/**
 * How a document write is applied:
 * - `create` — fail if a document with the same `_id` already exists.
 * - `createOrReplace` — overwrite any existing document (idempotent).
 * - `createIfNotExists` — no-op if it already exists (idempotent).
 */
export type CreateMode = "create" | "createOrReplace" | "createIfNotExists";

export interface CreateDocumentInput {
  /** The document body; must include `_type`. Supply `_id` to make writes idempotent. */
  document: JsonObject;
  /** Defaults to `createOrReplace`. */
  mode?: CreateMode;
}

/** A targeted patch against one document. Operations apply in the order Sanity defines. */
export interface PatchDocumentInput {
  id: string;
  /** Set fields to new values. */
  set?: JsonObject;
  /** Set fields only if currently missing. */
  setIfMissing?: JsonObject;
  /** Field paths to remove. */
  unset?: string[];
  /** Numeric fields to increment by the given amount. */
  inc?: Record<string, number>;
  /** Numeric fields to decrement by the given amount. */
  dec?: Record<string, number>;
  /** Only apply if the document is still at this revision (optimistic locking). */
  ifRevisionId?: string;
}

export interface DeleteDocumentInput {
  id: string;
}

export interface DeleteResult {
  /** Ids of documents removed (empty when nothing matched). */
  deletedIds: string[];
}

export interface DeleteByQueryInput {
  /** A GROQ query selecting the documents to delete. */
  query: string;
  params?: JsonObject;
}

/** A single raw mutation, as accepted by Sanity's mutate endpoint. */
export type Mutation = JsonObject;

export interface MutateInput {
  /** Raw mutations applied atomically in one transaction. */
  mutations: Mutation[];
}

export interface MutateResult {
  transactionId: string;
  /** One entry per affected document. */
  results: { id: string; operation: string }[];
}

export interface UploadAssetInput {
  /** `image` for the image pipeline (metadata/derivatives), `file` for any other file. */
  assetType: "image" | "file";
  /** File contents, base64-encoded. */
  base64: string;
  /** MIME type, e.g. `image/png`. */
  contentType: string;
  /** Original filename (stored as asset metadata). */
  filename?: string;
}

/** A stored asset, flattened into a JSON DTO. */
export interface AssetDTO {
  _id: string;
  url: string;
  assetType: "image" | "file";
  contentType: string | null;
  size: number | null;
  originalFilename: string | null;
}

export interface DeleteAssetInput {
  /** The asset document id (e.g. `image-abc-200x200-png`). */
  id: string;
}
