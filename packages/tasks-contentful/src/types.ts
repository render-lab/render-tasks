// Public JSON-serializable DTOs for the Contentful task pack.
//
// No transport type ever appears in a task signature (ADR-0003): the client maps
// raw Contentful responses into these plain shapes. `fields` cross the boundary
// locale-keyed exactly as Contentful stores them (`{ title: { "en-US": "Hi" } }`).
// Writes carry an explicit `version` for optimistic concurrency. Collections are
// byte-bounded before they are returned so no payload blows past the 4 MB cap.

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** Flat query parameters for the Delivery/Management APIs (e.g. `content_type`, `limit`, `order`, `fields.slug`). */
export type ContentfulQuery = Record<string, string | number | boolean | (string | number)[]>;

/** An entry, flattened into a JSON DTO. `fields` is locale-keyed. */
export interface EntryDTO {
  id: string;
  type: "Entry";
  contentType: string | null;
  version: number;
  publishedVersion: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  fields: JsonObject;
}

/** An asset, flattened into a JSON DTO. `fields` is locale-keyed. */
export interface AssetDTO {
  id: string;
  type: "Asset";
  version: number;
  publishedVersion: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  fields: JsonObject;
}

/** A content type (part of the content model), flattened into a JSON DTO. */
export interface ContentTypeDTO {
  id: string;
  name: string;
  displayField: string | null;
  fields: {
    id: string;
    name: string;
    type: string;
    required: boolean;
    localized: boolean;
  }[];
}

export interface EntryCollection {
  items: EntryDTO[];
  total: number;
  skip: number;
  limit: number;
}

export interface AssetCollection {
  items: AssetDTO[];
  total: number;
  skip: number;
  limit: number;
}

export interface ContentTypeCollection {
  items: ContentTypeDTO[];
  total: number;
  skip: number;
  limit: number;
}

export interface GetEntriesInput {
  query?: ContentfulQuery;
}

export interface GetEntryInput {
  id: string;
}

export interface CreateEntryInput {
  /** Content type id (sent as the `X-Contentful-Content-Type` header). */
  contentType: string;
  /** Locale-keyed field values. */
  fields: JsonObject;
  /** Supply an id to create with `PUT /entries/:id` (identifiable across a replay). */
  entryId?: string;
}

export interface UpdateEntryInput {
  id: string;
  /** Current entry version, for optimistic concurrency (`X-Contentful-Version`). */
  version: number;
  /** The full locale-keyed fields to set. */
  fields: JsonObject;
}

export interface PublishEntryInput {
  id: string;
  version: number;
}

export interface UnpublishEntryInput {
  id: string;
  version: number;
}

export interface DeleteEntryInput {
  id: string;
}

export interface GetAssetsInput {
  query?: ContentfulQuery;
}

export interface CreateAssetInput {
  /**
   * Locale-keyed asset fields, e.g.
   * `{ title: { "en-US": "Logo" }, file: { "en-US": { contentType, fileName, upload } } }`
   * where `upload` is a publicly fetchable URL Contentful pulls the bytes from.
   */
  fields: JsonObject;
  /** Supply an id to create with `PUT /assets/:id`. */
  assetId?: string;
  /** Locales whose files to process; defaults to every locale under `fields.file`. */
  processLocales?: string[];
}

export interface PublishAssetInput {
  id: string;
  version: number;
}

export interface GetContentTypesInput {
  query?: ContentfulQuery;
}
