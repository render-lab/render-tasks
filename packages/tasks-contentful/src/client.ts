import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  AssetCollection,
  AssetDTO,
  ContentTypeCollection,
  ContentTypeDTO,
  ContentfulQuery,
  CreateAssetInput,
  CreateEntryInput,
  EntryCollection,
  EntryDTO,
  GetContentTypesInput,
  JsonObject,
  JsonValue,
  PublishAssetInput,
  PublishEntryInput,
  UnpublishEntryInput,
  UpdateEntryInput,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of Contentful the tasks need. Impls depend on this port so they can
 * be unit-tested with a fake; the default implementation talks to the Delivery
 * (CDA) and Management (CMA) REST APIs over `fetch`. Only JSON DTOs cross this
 * boundary (ADR-0003).
 */
export interface ContentfulPort {
  getEntries(query: ContentfulQuery): Promise<EntryCollection>;
  getEntry(id: string): Promise<EntryDTO>;
  createEntry(input: CreateEntryInput): Promise<EntryDTO>;
  updateEntry(input: UpdateEntryInput): Promise<EntryDTO>;
  publishEntry(input: PublishEntryInput): Promise<EntryDTO>;
  unpublishEntry(input: UnpublishEntryInput): Promise<EntryDTO>;
  deleteEntry(id: string): Promise<void>;
  getAssets(query: ContentfulQuery): Promise<AssetCollection>;
  createAsset(input: CreateAssetInput): Promise<AssetDTO>;
  publishAsset(input: PublishAssetInput): Promise<AssetDTO>;
  getContentTypes(input: GetContentTypesInput): Promise<ContentTypeCollection>;
}

export interface ContentfulDeps {
  contentful: ContentfulPort;
}

const CDA_HOST = "https://cdn.contentful.com";
const CMA_HOST = "https://api.contentful.com";

/** The Render Workflows task-result ceiling; a result at or above it is rejected. */
const MAX_RESULT_BYTES = 4 * 1024 * 1024;

/** Recursively coerce an arbitrary value into a JSON-serializable value. */
export function toJson(value: unknown): JsonValue {
  if (value === null || value === undefined) return null;
  const t = typeof value;
  if (t === "string" || t === "boolean") return value as JsonValue;
  if (t === "number") return Number.isFinite(value as number) ? (value as number) : null;
  if (Array.isArray(value)) return value.map(toJson);
  if (t === "object") {
    const out: JsonObject = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      out[k] = toJson(v);
    }
    return out;
  }
  return null;
}

function asObject(value: unknown): JsonObject {
  const json = toJson(value);
  return json !== null && typeof json === "object" && !Array.isArray(json) ? json : {};
}

/** Reject an oversized JSON payload (measured in UTF-8 bytes) before it is returned. */
export function enforceResultBytes(value: unknown, op: string): void {
  const bytes = Buffer.byteLength(JSON.stringify(value ?? null), "utf8");
  if (bytes >= MAX_RESULT_BYTES) {
    throw new Error(
      `${op} returned ${bytes} bytes, at or above the 4 MB task-result limit. ` +
        `Narrow the query (a smaller limit, fewer linked entries, select fewer fields) and retry.`,
    );
  }
}

/** Serialize a flat Contentful query into a `?a=b&c=d` string (arrays become CSV). */
export function encodeQuery(query: ContentfulQuery | undefined): string {
  if (!query) return "";
  const pairs: string[] = [];
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    const val = Array.isArray(v) ? v.join(",") : String(v);
    pairs.push(`${encodeURIComponent(k)}=${encodeURIComponent(val)}`);
  }
  return pairs.length > 0 ? `?${pairs.join("&")}` : "";
}

// --- Mapping --------------------------------------------------------------

interface RawSys {
  id?: string;
  version?: number;
  revision?: number;
  publishedVersion?: number;
  createdAt?: string;
  updatedAt?: string;
  contentType?: { sys?: { id?: string } };
}
function sysOf(raw: unknown): RawSys {
  const o = asObject(raw);
  return (o.sys ?? {}) as RawSys;
}

function mapEntry(raw: unknown): EntryDTO {
  const sys = sysOf(raw);
  return {
    id: sys.id ?? "",
    type: "Entry",
    contentType: sys.contentType?.sys?.id ?? null,
    version: sys.version ?? sys.revision ?? 0,
    publishedVersion: typeof sys.publishedVersion === "number" ? sys.publishedVersion : null,
    createdAt: sys.createdAt ?? null,
    updatedAt: sys.updatedAt ?? null,
    fields: asObject(asObject(raw).fields),
  };
}

function mapAsset(raw: unknown): AssetDTO {
  const sys = sysOf(raw);
  return {
    id: sys.id ?? "",
    type: "Asset",
    version: sys.version ?? sys.revision ?? 0,
    publishedVersion: typeof sys.publishedVersion === "number" ? sys.publishedVersion : null,
    createdAt: sys.createdAt ?? null,
    updatedAt: sys.updatedAt ?? null,
    fields: asObject(asObject(raw).fields),
  };
}

function mapContentType(raw: unknown): ContentTypeDTO {
  const o = asObject(raw);
  const sys = sysOf(raw);
  const rawFields = Array.isArray(o.fields) ? o.fields : [];
  return {
    id: sys.id ?? "",
    name: typeof o.name === "string" ? o.name : "",
    displayField: typeof o.displayField === "string" ? o.displayField : null,
    fields: rawFields.map((f) => {
      const fo = asObject(f);
      return {
        id: typeof fo.id === "string" ? fo.id : "",
        name: typeof fo.name === "string" ? fo.name : "",
        type: typeof fo.type === "string" ? fo.type : "",
        required: fo.required === true,
        localized: fo.localized === true,
      };
    }),
  };
}

function collectionMeta(raw: unknown): { total: number; skip: number; limit: number } {
  const o = asObject(raw);
  return {
    total: typeof o.total === "number" ? o.total : 0,
    skip: typeof o.skip === "number" ? o.skip : 0,
    limit: typeof o.limit === "number" ? o.limit : 0,
  };
}

/** True when a createHttpClient error carries a given HTTP status in its message. */
function isStatus(err: unknown, status: number): boolean {
  return err instanceof Error && new RegExp(`failed: ${status}\\b`).test(err.message);
}

// --- Default fetch-backed port -------------------------------------------

export interface ContentfulFetchPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/**
 * Default Contentful port. Reads (`getEntries`, `getAssets`) hit the Delivery API
 * (`cdn.contentful.com`) with `CONTENTFUL_CDA_TOKEN`; `getEntry` and every write
 * hit the Management API (`api.contentful.com`) with `CONTENTFUL_CMA_TOKEN` so a
 * write can read the current `sys.version`. All credentials + the space/env are
 * read lazily on first use (fail-close, ADR-0007); a non-2xx response throws so
 * the durable retry fires (ADR-0005).
 */
export function fetchPort(opts: ContentfulFetchPortOptions = {}): ContentfulPort {
  const env = opts.env ?? process.env;

  const spaceId = (): string => {
    const s = env.CONTENTFUL_SPACE_ID;
    if (!s) throw new Error("CONTENTFUL_SPACE_ID is required for the contentful.* tasks.");
    return s;
  };
  const environment = (): string => env.CONTENTFUL_ENVIRONMENT || "master";
  const cdaToken = (): string => {
    const t = env.CONTENTFUL_CDA_TOKEN;
    if (!t) throw new Error("CONTENTFUL_CDA_TOKEN is required for contentful.getEntries/getAssets.");
    return t;
  };
  const cmaToken = (): string => {
    const t = env.CONTENTFUL_CMA_TOKEN;
    if (!t) throw new Error("CONTENTFUL_CMA_TOKEN is required for contentful write tasks and getEntry.");
    return t;
  };
  const base = (host: string) => () =>
    `${host}/spaces/${spaceId()}/environments/${environment()}`;

  const cda = createHttpClient({
    baseUrl: base(CDA_HOST),
    auth: () => ({ authorization: `Bearer ${cdaToken()}`, accept: "application/json" }),
    label: "Contentful CDA",
    fetchImpl: opts.fetchImpl,
  });
  const cma = createHttpClient({
    baseUrl: base(CMA_HOST),
    auth: () => ({
      authorization: `Bearer ${cmaToken()}`,
      "content-type": "application/vnd.contentful.management.v1+json",
    }),
    label: "Contentful CMA",
    fetchImpl: opts.fetchImpl,
  });

  const getAsset = async (id: string): Promise<AssetDTO> =>
    mapAsset(await cma.call(`/assets/${id}`));

  return {
    async getEntries(query) {
      const raw = await cda.call(`/entries${encodeQuery(query)}`);
      const items = (Array.isArray(asObject(raw).items) ? (asObject(raw).items as unknown[]) : []).map(
        mapEntry,
      );
      const result: EntryCollection = { items, ...collectionMeta(raw) };
      enforceResultBytes(result, "contentful.getEntries");
      return result;
    },

    async getEntry(id) {
      return mapEntry(await cma.call(`/entries/${id}`));
    },

    async createEntry(input) {
      const headers = { "x-contentful-content-type": input.contentType };
      const raw = input.entryId
        ? await cma.call(`/entries/${input.entryId}`, {
            method: "PUT",
            headers,
            body: { fields: input.fields },
          })
        : await cma.call(`/entries`, {
            method: "POST",
            headers,
            body: { fields: input.fields },
          });
      return mapEntry(raw);
    },

    async updateEntry(input) {
      const raw = await cma.call(`/entries/${input.id}`, {
        method: "PUT",
        headers: { "x-contentful-version": String(input.version) },
        body: { fields: input.fields },
      });
      return mapEntry(raw);
    },

    async publishEntry(input) {
      const raw = await cma.call(`/entries/${input.id}/published`, {
        method: "PUT",
        headers: { "x-contentful-version": String(input.version) },
      });
      return mapEntry(raw);
    },

    async unpublishEntry(input) {
      const raw = await cma.call(`/entries/${input.id}/published`, {
        method: "DELETE",
        headers: { "x-contentful-version": String(input.version) },
      });
      return mapEntry(raw);
    },

    async deleteEntry(id) {
      try {
        await cma.call(`/entries/${id}`, { method: "DELETE", responseType: "text" });
      } catch (err) {
        if (!isStatus(err, 404)) throw err;
      }
    },

    async getAssets(query) {
      const raw = await cda.call(`/assets${encodeQuery(query)}`);
      const items = (Array.isArray(asObject(raw).items) ? (asObject(raw).items as unknown[]) : []).map(
        mapAsset,
      );
      const result: AssetCollection = { items, ...collectionMeta(raw) };
      enforceResultBytes(result, "contentful.getAssets");
      return result;
    },

    async createAsset(input) {
      const created = input.assetId
        ? await cma.call(`/assets/${input.assetId}`, {
            method: "PUT",
            body: { fields: input.fields },
          })
        : await cma.call(`/assets`, { method: "POST", body: { fields: input.fields } });
      let asset = mapAsset(created);
      const fileField = asObject(asObject(input.fields).file);
      const locales = input.processLocales ?? Object.keys(fileField);
      for (const locale of locales) {
        await cma.call(`/assets/${asset.id}/files/${locale}/process`, {
          method: "PUT",
          headers: { "x-contentful-version": String(asset.version) },
          responseType: "text",
        });
        // Processing bumps the version; re-read so the next locale (and the
        // returned DTO) carry the current version.
        asset = await getAsset(asset.id);
      }
      return asset;
    },

    async publishAsset(input) {
      const raw = await cma.call(`/assets/${input.id}/published`, {
        method: "PUT",
        headers: { "x-contentful-version": String(input.version) },
      });
      return mapAsset(raw);
    },

    async getContentTypes(input) {
      const raw = await cma.call(`/content_types${encodeQuery(input.query)}`);
      const items = (Array.isArray(asObject(raw).items) ? (asObject(raw).items as unknown[]) : []).map(
        mapContentType,
      );
      const result: ContentTypeCollection = { items, ...collectionMeta(raw) };
      enforceResultBytes(result, "contentful.getContentTypes");
      return result;
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: ContentfulDeps = { contentful: fetchPort() };
