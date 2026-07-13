// Public JSON-serializable DTOs for the Strapi task pack.
//
// No transport type ever appears in a task signature (ADR-0003): the client maps
// raw Strapi responses into these plain shapes. Strapi 5 identifies documents by
// a stable `documentId`; entries and media files cross the boundary as open JSON
// objects (the attributes are your content model). List results are byte-bounded
// before they are returned so no payload blows past the 4 MB task-result cap.

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** A Strapi document — an open JSON object carrying at least a `documentId`. */
export interface StrapiDocument extends JsonObject {
  documentId: string;
}

/** A Strapi media-library file, flattened into a JSON DTO. */
export interface MediaFile {
  id: number;
  name: string;
  url: string;
  mime: string | null;
  size: number | null;
  alternativeText: string | null;
  caption: string | null;
}

/**
 * Common Strapi REST query parameters. Serialized qs-style (bracket notation),
 * matching what the `qs` library produces for the Strapi API. `filters` is an
 * open object so any operator (`$eq`, `$in`, `$contains`, …) passes through.
 */
export interface StrapiQuery {
  filters?: JsonObject;
  fields?: string[];
  sort?: string | string[];
  populate?: string | string[] | JsonObject;
  pagination?: {
    page?: number;
    pageSize?: number;
    start?: number;
    limit?: number;
    withCount?: boolean;
  };
  /** Filter by publication state (Strapi 5 Draft & Publish). Retrieval only. */
  status?: "draft" | "published";
  locale?: string;
}

export interface FindInput {
  /** The collection's plural API id, e.g. `articles`. */
  pluralApiId: string;
  query?: StrapiQuery;
}

export interface FindResult {
  data: StrapiDocument[];
  /** Response metadata, notably `meta.pagination`. */
  meta: JsonObject;
}

export interface FindOneInput {
  pluralApiId: string;
  documentId: string;
  query?: StrapiQuery;
}

export interface FindOneResult {
  data: StrapiDocument | null;
  meta: JsonObject;
}

export interface CreateInput {
  pluralApiId: string;
  /** The entry attributes. */
  data: JsonObject;
  query?: StrapiQuery;
}

export interface UpdateInput {
  pluralApiId: string;
  documentId: string;
  /** The attributes to change (partial update). */
  data: JsonObject;
  query?: StrapiQuery;
}

export interface WriteResult {
  data: StrapiDocument;
  meta: JsonObject;
}

export interface DeleteInput {
  pluralApiId: string;
  documentId: string;
}

export interface DeleteResult {
  documentId: string;
  deleted: true;
}

export interface UploadInput {
  /** File contents, base64-encoded. */
  base64: string;
  /** MIME type, e.g. `image/png`. */
  contentType: string;
  /** Filename stored in the Media Library. */
  filename: string;
  /**
   * Optionally attach the upload to an entry field: the target collection's UID
   * (e.g. `api::article.article`), its `documentId`, and the field name.
   */
  ref?: { uid: string; documentId: string; field: string };
}

export interface FindMediaInput {
  /** Optional qs-style filters/sort/pagination over the media library. */
  query?: StrapiQuery;
}

export interface DeleteMediaInput {
  /** Numeric media file id. */
  id: number;
}
