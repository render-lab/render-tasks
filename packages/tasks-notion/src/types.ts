// JSON-serializable DTOs for the notion.* tasks. Never return raw Notion SDK
// objects across a task boundary.

/** A simplified Notion property value — whatever a workflow can serialize. */
export type PropertyValue = string | number | boolean | string[] | null;

/** A Notion page, flattened to the fields a workflow needs. */
export interface PageDTO {
  id: string;
  /** notion.so URL of the page. */
  url: string;
  /** Plain-text title (from the page's title property), or "" if none. */
  title: string;
  /** Property name -> simplified value. */
  properties: Record<string, PropertyValue>;
  createdTime: string;
  lastEditedTime: string;
}

export interface QueryDatabaseInput {
  databaseId: string;
  /** Raw Notion filter object, passed through unchanged. */
  filter?: unknown;
  /** Raw Notion sorts array, passed through unchanged. */
  sorts?: unknown;
  /** Max pages to return. Default 50. */
  limit?: number;
}

/**
 * A simple property map. String -> rich_text, number -> number, boolean ->
 * checkbox, string[] -> multi_select. A plain object is passed through as an
 * already-formed Notion property value (escape hatch for select/date/relation).
 */
export type SimpleProperties = Record<string, PropertyValue | object>;

export interface UpsertPageInput {
  databaseId: string;
  /** Page title. Used both to write the title and to match an existing row. */
  title: string;
  /** Name of the database's title column. Notion's default is "Name". */
  titleProperty?: string;
  /** Additional properties to set (best-effort JS-type -> Notion mapping). */
  properties?: SimpleProperties;
  /** Minimal-markdown body. Written only when the page is CREATED, not on update. */
  markdown?: string;
}

export interface AppendBlockInput {
  pageId: string;
  /** Minimal-markdown, appended as blocks to the page. */
  markdown: string;
}

export interface AppendBlockResult {
  pageId: string;
  /** Number of blocks appended. */
  appended: number;
}

export interface PageToMarkdownInput {
  pageId: string;
}

export interface PageToMarkdownResult {
  /** Top-level blocks rendered to minimal markdown. */
  markdown: string;
  /** Number of top-level blocks read. */
  blocks: number;
}

export interface GetPageInput {
  pageId: string;
}

export interface SearchInput {
  /** Full-text query. Omit to list everything the integration can see. */
  query?: string;
  /**
   * Raw Notion search filter, passed through unchanged — e.g.
   * `{ property: "object", value: "page" }` to restrict to pages.
   */
  filter?: unknown;
  /** Max results to return. Default 50. */
  limit?: number;
}

/** A search hit, flattened to the fields a workflow needs to dedupe/route. */
export interface SearchResultDTO {
  id: string;
  /** Plain-text title of the page or database. */
  title: string;
  /** notion.so URL of the object. */
  url: string;
  /** "page" or "database". */
  object: string;
}

export interface UpdatePropertiesInput {
  pageId: string;
  /** Properties to set (best-effort JS-type -> Notion mapping, same as upsertPage). */
  properties: SimpleProperties;
}

export interface CreateDatabaseInput {
  /** Page under which the new database is created. */
  parentPageId: string;
  /** Database title (plain text). */
  title: string;
  /**
   * Raw Notion database schema, passed through unchanged — a map of column name
   * to a Notion property schema, e.g. `{ Name: { title: {} }, Done: { checkbox: {} } }`.
   * Must include exactly one `title` column.
   */
  properties: Record<string, unknown>;
}

export interface CreateDatabaseResult {
  id: string;
  /** notion.so URL of the new database. */
  url: string;
}

export interface ArchivePageInput {
  pageId: string;
}

export interface ArchivePageResult {
  id: string;
  archived: true;
}

export interface ListUsersInput {
  /** Max users to return. Default 100. */
  limit?: number;
}

/** A workspace user, flattened for assignee resolution. */
export interface UserDTO {
  id: string;
  /** Display name, or "" if none. */
  name: string;
  /** "person" or "bot". */
  type: string;
}
