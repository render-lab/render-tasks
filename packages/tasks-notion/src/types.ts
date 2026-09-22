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

export interface QueryDataSourceInput {
  dataSourceId: string;
  /** Raw Notion filter object, passed through unchanged. */
  filter?: unknown;
  /** Raw Notion sorts array, passed through unchanged. */
  sorts?: unknown;
  /** Page size for each Notion request. Default 100, max 100. */
  pageSize?: number;
  /** Cursor supplied by a previous query. */
  startCursor?: string;
  /** Max pages to return. Default 50. */
  limit?: number;
}

export interface QueryDataSourceResult {
  pages: PageDTO[];
  hasMore: boolean;
  nextCursor: string | null;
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
  /** Markdown body. Written only when the page is CREATED, not on update. */
  markdown?: string;
}

export interface AppendBlockInput {
  pageId: string;
  /** Markdown, converted to Notion blocks and appended to the page. */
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
  /** Top-level blocks rendered to markdown. */
  markdown: string;
  /** Number of top-level blocks read. */
  blocks: number;
}

export interface ListBlocksInput {
  pageId: string;
  /** Max top-level blocks. Default 200. */
  limit?: number;
  /** Cursor supplied by a previous listBlocks call. */
  startCursor?: string;
}

/** A top-level Notion block, flattened for anchoring comments to passages. */
export interface BlockDTO {
  id: string;
  type: string;
  /** Plain text of the block's rich_text, "" for media/dividers. */
  text: string;
  /** True when the block has nested children (e.g. a nested list item). */
  hasChildren: boolean;
}

export interface ListBlocksResult {
  blocks: BlockDTO[];
  hasMore: boolean;
  nextCursor: string | null;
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

export interface NotionRichTextInput {
  type: "text";
  text: { content: string };
  plain_text?: string;
}

export interface CreateCommentInput {
  parent:
    | { type: "page_id"; pageId: string }
    | { type: "block_id"; blockId: string };
  text?: string;
  richText?: NotionRichTextInput[];
}

export interface CommentDTO {
  id: string;
  parentType: "page_id" | "block_id";
  parentId: string;
  text: string;
  createdTime: string;
  lastEditedTime: string;
}

export interface ListCommentsInput {
  /** Page ids are also block ids in Notion's comments API. */
  blockId: string;
  /** Page size for each Notion request. Default 100, max 100. */
  pageSize?: number;
  /** Cursor supplied by a previous list call. */
  startCursor?: string;
  /** Max comments to return. Default 50. */
  limit?: number;
}

export interface ListCommentsResult {
  comments: CommentDTO[];
  hasMore: boolean;
  nextCursor: string | null;
}

/**
 * Upsert a row matched on an arbitrary property.
 *
 * `notion.upsertPage` matches on the title column only, which does not work when
 * the natural key is a field like a Gmail thread id and the title is a
 * human-readable summary. Notion has no native upsert, so this queries, then
 * updates or creates.
 */
export interface UpsertByPropertyInput {
  /** Data source to query. Notion API 2025-09-03 queries data sources, not databases. */
  dataSourceId: string;
  /** Database to create the row in when nothing matches. */
  databaseId: string;
  /** Property holding the natural key, e.g. "Thread ID". */
  matchProperty: string;
  matchValue: string;
  /**
   * Filter condition to match with, which must suit the property's Notion type.
   * Defaults to `rich_text`.
   */
  matchType?: "rich_text" | "title" | "url" | "email" | "number";
  /** Title for the row. Used only on create. */
  title?: string;
  /** Title column name. Defaults to "Name". */
  titleProperty?: string;
  /** Row fields to write, on both create and update. */
  properties?: SimpleProperties;
  /** Body markdown, written only on create, so a rerun never appends it twice. */
  markdown?: string;
}

export interface UpsertByPropertyResult extends PageDTO {
  /** True when a new row was created rather than an existing one updated. */
  created: boolean;
  /** How many rows matched the key. Above 1 means duplicates exist. */
  matched: number;
  /** True when a duplicate this call created was archived to resolve a race. */
  deduped: boolean;
}
