import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  CreateInput,
  DeleteInput,
  FindInput,
  FindMediaInput,
  FindOneInput,
  FindResult,
  FindOneResult,
  JsonObject,
  JsonValue,
  MediaFile,
  StrapiDocument,
  StrapiQuery,
  UpdateInput,
  UploadInput,
  WriteResult,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of Strapi the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation talks to the Strapi REST
 * API over `fetch`. Only JSON DTOs cross this boundary (ADR-0003).
 */
export interface StrapiPort {
  find(input: FindInput): Promise<FindResult>;
  findOne(input: FindOneInput): Promise<FindOneResult>;
  create(input: CreateInput): Promise<WriteResult>;
  update(input: UpdateInput): Promise<WriteResult>;
  delete(input: DeleteInput): Promise<void>;
  upload(input: UploadInput): Promise<MediaFile[]>;
  findMedia(input: FindMediaInput): Promise<MediaFile[]>;
  deleteMedia(id: number): Promise<MediaFile>;
}

export interface StrapiDeps {
  strapi: StrapiPort;
}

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
        `Narrow the request (tighter filters, a smaller pageSize, fewer populated relations) and retry.`,
    );
  }
}

/**
 * Serialize a {@link StrapiQuery} into a qs-style query string with bracket
 * notation (`filters[title][$eq]=x&sort[0]=name:asc`), URL-encoded. Matches what
 * the `qs` library produces for the Strapi REST API.
 */
export function encodeQuery(query: StrapiQuery | undefined): string {
  if (!query) return "";
  const pairs: string[] = [];
  const walk = (key: string, val: unknown): void => {
    if (val === undefined || val === null) return;
    if (Array.isArray(val)) {
      val.forEach((v, i) => walk(`${key}[${i}]`, v));
    } else if (typeof val === "object") {
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        walk(`${key}[${k}]`, v);
      }
    } else {
      pairs.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(val))}`);
    }
  };
  for (const [k, v] of Object.entries(query)) walk(k, v);
  return pairs.length > 0 ? `?${pairs.join("&")}` : "";
}

function toDocument(value: unknown): StrapiDocument {
  return asObject(value) as StrapiDocument;
}

function toMediaFile(value: unknown): MediaFile {
  const o = asObject(value);
  return {
    id: typeof o.id === "number" ? o.id : 0,
    name: typeof o.name === "string" ? o.name : "",
    url: typeof o.url === "string" ? o.url : "",
    mime: typeof o.mime === "string" ? o.mime : null,
    size: typeof o.size === "number" ? o.size : null,
    alternativeText: typeof o.alternativeText === "string" ? o.alternativeText : null,
    caption: typeof o.caption === "string" ? o.caption : null,
  };
}

export interface StrapiFetchPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

/**
 * Default Strapi port backed by the REST API. `STRAPI_URL` and `STRAPI_API_TOKEN`
 * are read lazily on the first port call (never at import); a missing var throws
 * a clear error on first use (fail-close, ADR-0007). A non-2xx response throws so
 * the durable retry fires (ADR-0005). Uploads use `fetch` + `FormData` directly
 * (multipart), so they bypass the shared JSON client.
 */
export function fetchPort(opts: StrapiFetchPortOptions = {}): StrapiPort {
  const env = opts.env ?? process.env;

  const baseUrl = (): string => {
    const url = env.STRAPI_URL;
    if (!url) throw new Error("STRAPI_URL is required for the strapi.* tasks.");
    return url.replace(/\/+$/, "");
  };
  const token = (): string => {
    const t = env.STRAPI_API_TOKEN;
    if (!t) throw new Error("STRAPI_API_TOKEN is required for the strapi.* tasks.");
    return t;
  };

  const { call } = createHttpClient({
    baseUrl,
    auth: () => ({ authorization: `Bearer ${token()}`, accept: "application/json" }),
    label: "Strapi API",
    fetchImpl: opts.fetchImpl,
  });

  const multipartFetch = (opts.fetchImpl ?? undefined) as
    | ((url: string, init: unknown) => Promise<{ ok: boolean; status: number; text(): Promise<string>; json(): Promise<any> }>)
    | undefined;

  return {
    async find(input) {
      const data = await call(`/api/${input.pluralApiId}${encodeQuery(input.query)}`);
      const result: FindResult = {
        data: (Array.isArray(data?.data) ? data.data : []).map(toDocument),
        meta: asObject(data?.meta),
      };
      enforceResultBytes(result, "strapi.find");
      return result;
    },
    async findOne(input) {
      const data = await call(
        `/api/${input.pluralApiId}/${input.documentId}${encodeQuery(input.query)}`,
      );
      const result: FindOneResult = {
        data: data?.data ? toDocument(data.data) : null,
        meta: asObject(data?.meta),
      };
      enforceResultBytes(result, "strapi.findOne");
      return result;
    },
    async create(input) {
      const data = await call(`/api/${input.pluralApiId}${encodeQuery(input.query)}`, {
        method: "POST",
        body: { data: input.data },
      });
      return { data: toDocument(data?.data), meta: asObject(data?.meta) };
    },
    async update(input) {
      const data = await call(
        `/api/${input.pluralApiId}/${input.documentId}${encodeQuery(input.query)}`,
        { method: "PUT", body: { data: input.data } },
      );
      return { data: toDocument(data?.data), meta: asObject(data?.meta) };
    },
    async delete(input) {
      await call(`/api/${input.pluralApiId}/${input.documentId}`, {
        method: "DELETE",
        responseType: "text",
      });
    },
    async upload(input) {
      const doFetch =
        multipartFetch ?? (globalThis.fetch as unknown as NonNullable<typeof multipartFetch>);
      const form = new FormData();
      const bytes = Buffer.from(input.base64, "base64");
      form.append(
        "files",
        new Blob([bytes], { type: input.contentType }),
        input.filename,
      );
      if (input.ref) {
        form.append("ref", input.ref.uid);
        form.append("refId", input.ref.documentId);
        form.append("field", input.ref.field);
      }
      const res = await doFetch(`${baseUrl()}/api/upload`, {
        method: "POST",
        headers: { authorization: `Bearer ${token()}` },
        body: form,
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new Error(`Strapi API /api/upload failed: ${res.status} ${detail}`.trim());
      }
      const data = await res.json();
      return (Array.isArray(data) ? data : []).map(toMediaFile);
    },
    async findMedia(input) {
      const data = await call(`/api/upload/files${encodeQuery(input.query)}`);
      const files = (Array.isArray(data) ? data : []).map(toMediaFile);
      enforceResultBytes(files, "strapi.findMedia");
      return files;
    },
    async deleteMedia(id) {
      const data = await call(`/api/upload/files/${id}`, { method: "DELETE" });
      return toMediaFile(data);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: StrapiDeps = { strapi: fetchPort() };
