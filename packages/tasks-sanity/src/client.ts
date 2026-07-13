import { createClient } from "@sanity/client";
import type {
  AssetDTO,
  CreateMode,
  JsonObject,
  JsonValue,
  Mutation,
  MutateResult,
  PatchDocumentInput,
  SanityDocument,
} from "./types.js";

/**
 * The slice of Sanity the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps `@sanity/client`.
 * Only JSON DTOs cross this boundary — no SDK type escapes (ADR-0003).
 */
export interface SanityPort {
  query(query: string, params: JsonObject): Promise<JsonValue>;
  getDocument(id: string): Promise<SanityDocument | null>;
  getDocuments(ids: string[]): Promise<(SanityDocument | null)[]>;
  create(document: JsonObject, mode: CreateMode): Promise<SanityDocument>;
  patch(input: PatchDocumentInput): Promise<SanityDocument>;
  delete(id: string): Promise<string[]>;
  deleteByQuery(query: string, params: JsonObject): Promise<string[]>;
  mutate(mutations: Mutation[]): Promise<MutateResult>;
  uploadAsset(
    assetType: "image" | "file",
    data: Uint8Array,
    contentType: string,
    filename: string | undefined,
  ): Promise<AssetDTO>;
  deleteAsset(id: string): Promise<string[]>;
}

export interface SanityDeps {
  sanity: SanityPort;
}

// --- Structural SDK seam --------------------------------------------------
//
// These shapes name only the exact `@sanity/client` surface this port calls,
// described by package-local types rather than the SDK's generated models. This
// keeps the injected test fake trivial and stops any SDK type from leaking out
// of `client.ts`.

interface RawMutationResult {
  transactionId: string;
  documentIds?: string[];
  results: { id: string; operation: string; document?: unknown }[];
}
interface RawAsset {
  _id: string;
  url: string;
  mimeType?: string;
  size?: number;
  originalFilename?: string | null;
}
interface SanityPatchLike {
  commit(options?: { ifRevisionId?: string }): Promise<unknown>;
}
interface SanityAssetsLike {
  upload(
    assetType: "image" | "file",
    body: Uint8Array,
    options?: { contentType?: string; filename?: string },
  ): Promise<RawAsset>;
}
interface SanityClientLike {
  fetch(query: string, params?: JsonObject): Promise<unknown>;
  getDocument(id: string): Promise<unknown>;
  getDocuments(ids: string[]): Promise<(unknown | null)[]>;
  create(doc: JsonObject): Promise<unknown>;
  createOrReplace(doc: JsonObject): Promise<unknown>;
  createIfNotExists(doc: JsonObject): Promise<unknown>;
  patch(id: string, operations: Record<string, unknown>): SanityPatchLike;
  delete(selection: string | { query: string; params?: JsonObject }): Promise<RawMutationResult>;
  mutate(mutations: Mutation[]): Promise<RawMutationResult>;
  assets: SanityAssetsLike;
}

/** Factory seam so tests inject a fake instead of constructing the real client. */
export type SanityCreateClient = (config: {
  projectId: string;
  dataset: string;
  apiVersion: string;
  token: string;
  useCdn: false;
  maxRetries: number;
}) => SanityClientLike;

export interface SanityPortOptions {
  env?: NodeJS.ProcessEnv;
  createSanityClient?: SanityCreateClient;
}

// --- JSON + mapping helpers ----------------------------------------------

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

/** Coerce a raw document into a JSON object DTO (must carry `_id` + `_type`). */
function toDocument(value: unknown): SanityDocument {
  const json = toJson(value);
  if (json === null || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("Sanity returned a non-object where a document was expected.");
  }
  return json as SanityDocument;
}

/** Reject an oversized JSON payload (measured in UTF-8 bytes) before it is returned. */
export function enforceResultBytes(value: unknown, op: string): void {
  const bytes = Buffer.byteLength(JSON.stringify(value ?? null), "utf8");
  if (bytes >= MAX_RESULT_BYTES) {
    throw new Error(
      `${op} returned ${bytes} bytes, at or above the 4 MB task-result limit. ` +
        `Narrow the query (project fewer fields, request fewer documents) and retry.`,
    );
  }
}

function toAssetDTO(raw: RawAsset, assetType: "image" | "file"): AssetDTO {
  return {
    _id: raw._id,
    url: raw.url,
    assetType,
    contentType: raw.mimeType ?? null,
    size: typeof raw.size === "number" ? raw.size : null,
    originalFilename: raw.originalFilename ?? null,
  };
}

function deletedIds(result: RawMutationResult): string[] {
  if (Array.isArray(result.documentIds)) return result.documentIds;
  return (result.results ?? []).map((r) => r.id);
}

/** Build the `@sanity/client` patch-operations object from the DTO input. */
function patchOperations(input: PatchDocumentInput): Record<string, unknown> {
  const ops: Record<string, unknown> = {};
  if (input.set) ops.set = input.set;
  if (input.setIfMissing) ops.setIfMissing = input.setIfMissing;
  if (input.unset) ops.unset = input.unset;
  if (input.inc) ops.inc = input.inc;
  if (input.dec) ops.dec = input.dec;
  return ops;
}

// --- Default SDK-backed port ---------------------------------------------

/** Default API version — pinned so query/mutation behavior is stable over time. */
const DEFAULT_API_VERSION = "v2025-02-19";

/** Default factory: constructs the real `@sanity/client` with vendor retries off. */
const defaultCreateClient: SanityCreateClient = (config) =>
  // The real client satisfies the methods `SanityClientLike` names; its generated
  // models don't line up structurally, so we assert the seam here — the one place
  // the concrete SDK meets the port.
  createClient(config) as unknown as SanityClientLike;

/**
 * Default Sanity port backed by `@sanity/client`.
 *
 * `SANITY_PROJECT_ID`, `SANITY_DATASET`, and `SANITY_API_TOKEN` are read lazily
 * on the first port call (never at import), and the client is constructed with
 * `useCdn: false` (writes and fresh reads) and `maxRetries: 0` so the durable
 * task retry is the single source of truth (ADR-0005, ADR-0007).
 */
export function sanitySdkPort(options: SanityPortOptions = {}): SanityPort {
  const env = options.env ?? process.env;
  const create = options.createSanityClient ?? defaultCreateClient;
  let client: SanityClientLike | undefined;

  const getClient = (): SanityClientLike => {
    if (!client) {
      const projectId = env.SANITY_PROJECT_ID;
      const dataset = env.SANITY_DATASET;
      const token = env.SANITY_API_TOKEN;
      if (!projectId || !dataset) {
        throw new Error(
          "SANITY_PROJECT_ID and SANITY_DATASET are required for the sanity.* tasks; " +
            "they are read lazily on first use.",
        );
      }
      if (!token) {
        throw new Error(
          "SANITY_API_TOKEN is required for the sanity.* tasks (reads of private data " +
            "and all writes); it is read lazily on first use.",
        );
      }
      client = create({
        projectId,
        dataset,
        apiVersion: env.SANITY_API_VERSION || DEFAULT_API_VERSION,
        token,
        useCdn: false,
        maxRetries: 0,
      });
    }
    return client;
  };

  return {
    async query(query, params) {
      return toJson(await getClient().fetch(query, params));
    },
    async getDocument(id) {
      const raw = await getClient().getDocument(id);
      return raw === null || raw === undefined ? null : toDocument(raw);
    },
    async getDocuments(ids) {
      const raw = await getClient().getDocuments(ids);
      return raw.map((d) => (d === null || d === undefined ? null : toDocument(d)));
    },
    async create(document, mode) {
      const c = getClient();
      const raw =
        mode === "create"
          ? await c.create(document)
          : mode === "createIfNotExists"
            ? await c.createIfNotExists(document)
            : await c.createOrReplace(document);
      return toDocument(raw);
    },
    async patch(input) {
      const raw = await getClient()
        .patch(input.id, patchOperations(input))
        .commit(input.ifRevisionId ? { ifRevisionId: input.ifRevisionId } : {});
      return toDocument(raw);
    },
    async delete(id) {
      return deletedIds(await getClient().delete(id));
    },
    async deleteByQuery(query, params) {
      return deletedIds(await getClient().delete({ query, params }));
    },
    async mutate(mutations) {
      const raw = await getClient().mutate(mutations);
      return {
        transactionId: raw.transactionId,
        results: (raw.results ?? []).map((r) => ({ id: r.id, operation: r.operation })),
      };
    },
    async uploadAsset(assetType, data, contentType, filename) {
      const raw = await getClient().assets.upload(assetType, data, {
        contentType,
        ...(filename ? { filename } : {}),
      });
      return toAssetDTO(raw, assetType);
    },
    async deleteAsset(id) {
      return deletedIds(await getClient().delete(id));
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: SanityDeps = { sanity: sanitySdkPort() };
