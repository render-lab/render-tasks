import { Client } from "@notionhq/client";
import { richTextToPlain } from "./markdown.js";
import type {
  CreateDatabaseResult,
  PageDTO,
  PropertyValue,
  SearchResultDTO,
  SimpleProperties,
  UserDTO,
} from "./types.js";

/** Minimal raw shapes we read off the Notion API — never crossed a task boundary. */
export interface RawProperty {
  type?: string;
  [key: string]: unknown;
}

export interface RawPage {
  id: string;
  url?: string;
  created_time?: string;
  last_edited_time?: string;
  properties?: Record<string, RawProperty>;
}

export interface RawBlock {
  type?: string;
  [key: string]: unknown;
}

/** A raw search hit — either a page (has `properties`) or a database (has `title`). */
export interface RawSearchResult {
  id: string;
  object?: string;
  url?: string;
  title?: Array<{ plain_text?: string; text?: { content?: string } }>;
  properties?: Record<string, RawProperty>;
}

export interface RawDatabase {
  id: string;
  url?: string;
}

export interface RawUser {
  id: string;
  name?: string | null;
  type?: string;
}

/**
 * The slice of Notion the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps @notionhq/client.
 */
export interface NotionPort {
  queryDatabase(
    databaseId: string,
    filter: unknown,
    sorts: unknown,
    limit: number,
  ): Promise<RawPage[]>;
  createPage(
    databaseId: string,
    properties: Record<string, unknown>,
    children: unknown[],
  ): Promise<RawPage>;
  updatePage(pageId: string, properties: Record<string, unknown>): Promise<RawPage>;
  appendChildren(pageId: string, children: unknown[]): Promise<number>;
  listChildren(pageId: string): Promise<RawBlock[]>;
  retrievePage(pageId: string): Promise<RawPage>;
  search(query: string | undefined, filter: unknown, limit: number): Promise<RawSearchResult[]>;
  archivePage(pageId: string): Promise<RawPage>;
  createDatabase(
    parentPageId: string,
    title: unknown,
    properties: Record<string, unknown>,
  ): Promise<RawDatabase>;
  listUsers(limit: number): Promise<RawUser[]>;
}

export interface NotionDeps {
  notion: NotionPort;
}

/** Reduce one raw Notion property to a JSON-serializable value. */
export function simplifyProperty(prop: RawProperty): PropertyValue {
  switch (prop.type) {
    case "title":
    case "rich_text":
      return richTextToPlain(
        (prop[prop.type] as Parameters<typeof richTextToPlain>[0]) ?? [],
      );
    case "number":
      return (prop.number as number | null) ?? null;
    case "checkbox":
      return Boolean(prop.checkbox);
    case "select":
      return (prop.select as { name?: string } | null)?.name ?? null;
    case "status":
      return (prop.status as { name?: string } | null)?.name ?? null;
    case "multi_select":
      return ((prop.multi_select as Array<{ name: string }>) ?? []).map((o) => o.name);
    case "url":
    case "email":
    case "phone_number":
    case "created_time":
    case "last_edited_time":
      return (prop[prop.type] as string | null) ?? null;
    case "date":
      return (prop.date as { start?: string } | null)?.start ?? null;
    case "people":
      return ((prop.people as Array<{ id: string }>) ?? []).map((p) => p.id);
    default:
      return null;
  }
}

/** Flatten a raw Notion page into our JSON-serializable DTO. */
export function simplifyPage(raw: RawPage): PageDTO {
  const props = raw.properties ?? {};
  const out: Record<string, PropertyValue> = {};
  let title = "";
  for (const [name, prop] of Object.entries(props)) {
    const value = simplifyProperty(prop);
    out[name] = value;
    if (prop.type === "title" && typeof value === "string") title = value;
  }
  return {
    id: raw.id,
    url: raw.url ?? "",
    title,
    properties: out,
    createdTime: raw.created_time ?? "",
    lastEditedTime: raw.last_edited_time ?? "",
  };
}

/** Flatten a raw Notion search hit (page or database) into our DTO. */
export function simplifySearchResult(raw: RawSearchResult): SearchResultDTO {
  const object = raw.object ?? "page";
  let title = "";
  if (object === "database") {
    title = richTextToPlain(raw.title ?? []);
  } else if (raw.properties) {
    title = simplifyPage({ id: raw.id, properties: raw.properties }).title;
  }
  return { id: raw.id, title, url: raw.url ?? "", object };
}

/** Flatten a raw Notion database into a lightweight reference DTO. */
export function simplifyDatabase(raw: RawDatabase): CreateDatabaseResult {
  return { id: raw.id, url: raw.url ?? "" };
}

/** Flatten a raw Notion user into our DTO. */
export function simplifyUser(raw: RawUser): UserDTO {
  return { id: raw.id, name: raw.name ?? "", type: raw.type ?? "" };
}

/**
 * Convert one simple JS value to a Notion property value. Objects are assumed to
 * already be Notion property values and pass through untouched — the escape hatch
 * for types we don't model (select, date, relation, ...). Returns null to signal
 * "skip this property".
 */
export function buildProperty(value: PropertyValue | object): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "string")
    return { rich_text: [{ type: "text", text: { content: value } }] };
  if (typeof value === "number") return { number: value };
  if (typeof value === "boolean") return { checkbox: value };
  if (Array.isArray(value))
    return { multi_select: value.map((name) => ({ name: String(name) })) };
  return value; // already a Notion property value
}

/** Build a Notion properties payload: the title column plus any extra simple props. */
export function buildProperties(
  title: string,
  titleProperty: string,
  properties: SimpleProperties,
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    [titleProperty]: { title: [{ type: "text", text: { content: title } }] },
  };
  for (const [name, value] of Object.entries(properties)) {
    if (name === titleProperty) continue; // title is set from `title`, not overridden
    const built = buildProperty(value);
    if (built !== null) out[name] = built;
  }
  return out;
}

/**
 * Default Notion port backed by @notionhq/client. The client is constructed
 * lazily on first use, so importing the package never requires a NOTION_TOKEN.
 */
export function notionPort(): NotionPort {
  let client: Client | undefined;
  const get = () => (client ??= new Client({ auth: process.env.NOTION_TOKEN }));

  return {
    async queryDatabase(databaseId, filter, sorts, limit) {
      // Notion caps page_size at 100; accumulate across pages up to `limit`.
      const out: RawPage[] = [];
      let cursor: string | undefined;
      while (out.length < limit) {
        const res = (await get().databases.query({
          database_id: databaseId,
          ...(filter ? { filter } : {}),
          ...(sorts ? { sorts } : {}),
          page_size: Math.min(100, limit - out.length),
          ...(cursor ? { start_cursor: cursor } : {}),
        } as never)) as { results: RawPage[]; has_more?: boolean; next_cursor?: string | null };
        out.push(...res.results);
        if (!res.has_more || !res.next_cursor) break;
        cursor = res.next_cursor;
      }
      return out.slice(0, limit);
    },
    async createPage(databaseId, properties, children) {
      return (await get().pages.create({
        parent: { database_id: databaseId },
        properties,
        ...(children.length ? { children } : {}),
      } as never)) as RawPage;
    },
    async updatePage(pageId, properties) {
      return (await get().pages.update({
        page_id: pageId,
        properties,
      } as never)) as RawPage;
    },
    async appendChildren(pageId, children) {
      if (children.length === 0) return 0;
      const res = (await get().blocks.children.append({
        block_id: pageId,
        children,
      } as never)) as { results: unknown[] };
      return res.results.length;
    },
    async listChildren(pageId) {
      const out: RawBlock[] = [];
      let cursor: string | undefined;
      do {
        const res = (await get().blocks.children.list({
          block_id: pageId,
          ...(cursor ? { start_cursor: cursor } : {}),
        } as never)) as { results: RawBlock[]; has_more?: boolean; next_cursor?: string | null };
        out.push(...res.results);
        cursor = res.has_more && res.next_cursor ? res.next_cursor : undefined;
      } while (cursor);
      return out;
    },
    async retrievePage(pageId) {
      return (await get().pages.retrieve({ page_id: pageId } as never)) as RawPage;
    },
    async search(query, filter, limit) {
      // Notion caps page_size at 100; accumulate across pages up to `limit`.
      const out: RawSearchResult[] = [];
      let cursor: string | undefined;
      while (out.length < limit) {
        const res = (await get().search({
          ...(query ? { query } : {}),
          ...(filter ? { filter } : {}),
          page_size: Math.min(100, limit - out.length),
          ...(cursor ? { start_cursor: cursor } : {}),
        } as never)) as {
          results: RawSearchResult[];
          has_more?: boolean;
          next_cursor?: string | null;
        };
        out.push(...res.results);
        if (!res.has_more || !res.next_cursor) break;
        cursor = res.next_cursor;
      }
      return out.slice(0, limit);
    },
    async archivePage(pageId) {
      return (await get().pages.update({
        page_id: pageId,
        archived: true,
      } as never)) as RawPage;
    },
    async createDatabase(parentPageId, title, properties) {
      return (await get().databases.create({
        parent: { type: "page_id", page_id: parentPageId },
        title,
        properties,
      } as never)) as RawDatabase;
    },
    async listUsers(limit) {
      const out: RawUser[] = [];
      let cursor: string | undefined;
      while (out.length < limit) {
        const res = (await get().users.list({
          page_size: Math.min(100, limit - out.length),
          ...(cursor ? { start_cursor: cursor } : {}),
        } as never)) as { results: RawUser[]; has_more?: boolean; next_cursor?: string | null };
        out.push(...res.results);
        if (!res.has_more || !res.next_cursor) break;
        cursor = res.next_cursor;
      }
      return out.slice(0, limit);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: NotionDeps = { notion: notionPort() };
