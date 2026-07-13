import { Pinecone } from "@pinecone-database/pinecone";
import type {
  CreateNamespaceInput,
  DeleteVectorsInput,
  FetchVectorsInput,
  FetchVectorsResult,
  ImportDTO,
  ImportStatus,
  IndexDTO,
  IndexStatus,
  JsonObject,
  JsonValue,
  ListNamespacesInput,
  ListNamespacesResult,
  MetadataSchema,
  NamespaceDTO,
  PineconeCloud,
  PineconeMetric,
  ProvisionIndexInput,
  SearchInput,
  SearchMatchDTO,
  SearchResult,
  StartImportInput,
  UpsertVectorsInput,
} from "./types.js";

/**
 * The slice of Pinecone the tasks need. Impls depend on this port so they can
 * be unit-tested with a fake; the default implementation wraps
 * `@pinecone-database/pinecone`. Only JSON DTOs cross this boundary — no SDK
 * type escapes (ADR-0003).
 */
export interface PineconePort {
  ensureIndex(input: ProvisionIndexInput): Promise<IndexDTO>;
  describeIndex(name: string): Promise<IndexDTO>;
  deleteIndex(name: string): Promise<void>;
  createNamespace(input: CreateNamespaceInput): Promise<NamespaceDTO>;
  listNamespaces(input: ListNamespacesInput): Promise<ListNamespacesResult>;
  deleteNamespace(indexName: string, name: string): Promise<void>;
  upsertVectors(input: UpsertVectorsInput): Promise<number>;
  fetchVectors(input: FetchVectorsInput): Promise<FetchVectorsResult>;
  deleteVectors(input: DeleteVectorsInput): Promise<void>;
  search(input: SearchInput): Promise<SearchResult>;
  startImport(input: StartImportInput): Promise<ImportDTO>;
  getImport(indexName: string, importId: string): Promise<ImportDTO>;
  cancelImport(indexName: string, importId: string): Promise<void>;
}

export interface PineconeDeps {
  pinecone: PineconePort;
}

// --- Structural SDK seam --------------------------------------------------
//
// These shapes name only the exact `@pinecone-database/pinecone` surface this
// port calls, described by package-local types rather than the SDK's generated
// models. This keeps the injected test fake trivial and stops any SDK type from
// leaking out of `client.ts`. Deliberately absent: every internal waiter — the
// durable retry owns the waiting, so the port never polls internally.

export interface PineconeSdkIndexModel {
  name: string;
  dimension?: number;
  metric: string;
  host: string;
  deletionProtection?: string;
  tags?: Record<string, string>;
  spec?: { serverless?: { cloud?: string; region?: string } };
  status: { ready: boolean; state: string };
}
export interface PineconeSdkRecord {
  id: string;
  values?: number[];
  sparseValues?: { indices: number[]; values: number[] };
  metadata?: Record<string, unknown>;
}
export interface PineconeSdkScoredRecord extends PineconeSdkRecord {
  score?: number;
}
export interface PineconeSdkQueryResponse {
  matches?: PineconeSdkScoredRecord[];
  namespace?: string;
}
export interface PineconeSdkFetchResponse {
  records: Record<string, PineconeSdkRecord>;
  namespace?: string;
}
export interface PineconeSdkNamespaceDescription {
  name?: string;
  recordCount?: number;
  schema?: MetadataSchema;
}
export interface PineconeSdkListNamespacesResponse {
  namespaces?: PineconeSdkNamespaceDescription[];
  pagination?: { next?: string };
  totalCount?: number;
}
export interface PineconeSdkImportModel {
  id?: string;
  uri?: string;
  status?: string;
  createdAt?: Date | string;
  finishedAt?: Date | string;
  percentComplete?: number;
  error?: string;
}
export interface PineconeSdkDataIndex {
  upsert(options: { records: PineconeSdkRecord[]; namespace?: string }): Promise<void>;
  fetch(options: { ids: string[]; namespace?: string }): Promise<PineconeSdkFetchResponse>;
  query(options: {
    topK: number;
    vector?: number[];
    id?: string;
    filter?: object;
    includeValues?: boolean;
    includeMetadata?: boolean;
    namespace?: string;
  }): Promise<PineconeSdkQueryResponse>;
  deleteMany(options: { ids?: string[]; filter?: object; namespace?: string }): Promise<void>;
  deleteAll(options?: { namespace?: string }): Promise<void>;
  createNamespace(options: {
    name: string;
    schema?: MetadataSchema;
  }): Promise<PineconeSdkNamespaceDescription>;
  listNamespaces(options?: {
    limit?: number;
    paginationToken?: string;
    prefix?: string;
  }): Promise<PineconeSdkListNamespacesResponse>;
  describeNamespace(namespace: string): Promise<PineconeSdkNamespaceDescription>;
  deleteNamespace(namespace: string): Promise<void>;
  startImport(options: {
    uri: string;
    errorMode?: "abort" | "continue";
    integration?: string;
  }): Promise<{ id?: string }>;
  describeImport(id: string): Promise<PineconeSdkImportModel>;
  cancelImport(id: string): Promise<object>;
}
export interface PineconeSdk {
  describeIndex(name: string): Promise<PineconeSdkIndexModel>;
  createIndex(options: {
    name: string;
    dimension: number;
    metric: PineconeMetric;
    spec: { serverless: { cloud: PineconeCloud; region: string } };
    deletionProtection?: "enabled" | "disabled";
    tags?: Record<string, string>;
  }): Promise<PineconeSdkIndexModel | void>;
  deleteIndex(name: string): Promise<void>;
  index(options: { host: string }): PineconeSdkDataIndex;
}

/** Factory seam so tests inject a fake instead of constructing `Pinecone`. */
export type PineconeCreateClient = (config: {
  apiKey: string;
  maxRetries: number;
}) => PineconeSdk;

export interface PineconeSdkPortOptions {
  env?: NodeJS.ProcessEnv;
  createClient?: PineconeCreateClient;
}

// --- JSON + mapping helpers ----------------------------------------------

/** The Render Workflows task-result ceiling; a result at or above it is rejected. */
const MAX_RESULT_BYTES = 4 * 1024 * 1024;

/** Recursively coerce an arbitrary SDK value into a JSON-serializable value. */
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

/** Coerce a value into a JSON object (arrays and non-objects collapse to `{}`). */
function asJsonObject(value: unknown): JsonObject {
  const json = toJson(value);
  return json !== null && typeof json === "object" && !Array.isArray(json) ? json : {};
}

/** Reject an oversized JSON payload (measured in UTF-8 bytes) before it is returned. */
function enforceResultBytes(value: unknown, op: string): void {
  const bytes = Buffer.byteLength(JSON.stringify(value), "utf8");
  if (bytes >= MAX_RESULT_BYTES) {
    throw new Error(
      `${op} returned ${bytes} bytes, at or above the 4 MB task-result limit. ` +
        `Lower the limit (fewer IDs, a smaller topK, or a tighter page) and retry.`,
    );
  }
}

function toIso(value: Date | string | undefined): string | null {
  if (value === undefined || value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function mapMetric(metric: string): PineconeMetric {
  return metric === "dotproduct" || metric === "euclidean" ? metric : "cosine";
}

function mapCloud(cloud: string | undefined): PineconeCloud | null {
  return cloud === "aws" || cloud === "gcp" || cloud === "azure" ? cloud : null;
}

function mapIndexStatus(state: string): IndexStatus {
  switch (state) {
    case "Ready":
      return "Ready";
    case "Initializing":
      return "Initializing";
    case "ScalingUp":
    case "ScalingUpPodSize":
      return "ScalingUp";
    case "ScalingDown":
    case "ScalingDownPodSize":
      return "ScalingDown";
    case "Terminating":
      return "Terminating";
    default:
      return "Unknown";
  }
}

function mapImportStatus(status: string | undefined): ImportStatus {
  switch (status) {
    case "Pending":
    case "InProgress":
    case "Completed":
    case "Failed":
    case "Cancelled":
      return status;
    default:
      return "Unknown";
  }
}

function toIndexDTO(model: PineconeSdkIndexModel): IndexDTO {
  return {
    name: model.name,
    host: model.host,
    dimension: model.dimension ?? 0,
    metric: mapMetric(model.metric),
    cloud: mapCloud(model.spec?.serverless?.cloud),
    region: model.spec?.serverless?.region ?? null,
    status: mapIndexStatus(model.status.state),
    ready: model.status.ready,
  };
}

function toNamespaceDTO(nd: PineconeSdkNamespaceDescription): NamespaceDTO {
  return {
    name: nd.name ?? "",
    recordCount: typeof nd.recordCount === "number" ? nd.recordCount : null,
    schema: nd.schema ?? null,
  };
}

function toImportDTO(model: PineconeSdkImportModel, fallbackId: string): ImportDTO {
  return {
    id: model.id ?? fallbackId,
    uri: model.uri ?? "",
    status: mapImportStatus(model.status),
    createdAt: toIso(model.createdAt),
    finishedAt: toIso(model.finishedAt),
    percentComplete: typeof model.percentComplete === "number" ? model.percentComplete : null,
    error: model.error ?? null,
  };
}

function toSdkRecord(v: UpsertVectorsInput["vectors"][number]): PineconeSdkRecord {
  return {
    id: v.id,
    values: v.values,
    ...(v.sparseValues ? { sparseValues: v.sparseValues } : {}),
    ...(v.metadata ? { metadata: v.metadata } : {}),
  };
}

function fromSdkRecord(rec: PineconeSdkRecord) {
  return {
    id: rec.id,
    values: rec.values ?? [],
    ...(rec.sparseValues
      ? { sparseValues: { indices: rec.sparseValues.indices, values: rec.sparseValues.values } }
      : {}),
    ...(rec.metadata !== undefined ? { metadata: asJsonObject(rec.metadata) } : {}),
  };
}

function toSearchMatch(m: PineconeSdkScoredRecord): SearchMatchDTO {
  return {
    id: m.id,
    score: typeof m.score === "number" ? m.score : 0,
    ...(m.values !== undefined ? { values: m.values } : {}),
    ...(m.metadata !== undefined ? { metadata: asJsonObject(m.metadata) } : {}),
  };
}

// --- Error classification -------------------------------------------------
//
// `@pinecone-database/pinecone` throws `PineconeNotFoundError` /
// `PineconeConflictError` (named subclasses of `Error`, some also carrying a
// numeric `status`). A find-or-create races surface as a conflict; a repeated
// cancel/delete against a missing or already-terminal resource surfaces as a
// 404/409.

function errorName(err: unknown): string {
  return err && typeof err === "object" && typeof (err as { name?: unknown }).name === "string"
    ? (err as { name: string }).name
    : "";
}

function errorStatus(err: unknown): number | undefined {
  if (err && typeof err === "object") {
    const e = err as { status?: unknown; statusCode?: unknown };
    if (typeof e.status === "number") return e.status;
    if (typeof e.statusCode === "number") return e.statusCode;
  }
  return undefined;
}

function isNotFound(err: unknown): boolean {
  return errorName(err).includes("NotFound") || errorStatus(err) === 404;
}

function isConflict(err: unknown): boolean {
  return errorName(err).includes("Conflict") || errorStatus(err) === 409;
}

/** A delete/cancel against a missing or already-terminal resource is success. */
function isAbsentOrTerminal(err: unknown): boolean {
  return isNotFound(err) || isConflict(err);
}

function immutableMismatches(existing: IndexDTO, input: ProvisionIndexInput): string[] {
  const mismatches: string[] = [];
  if (existing.dimension !== input.dimension) {
    mismatches.push(`dimension ${existing.dimension} != ${input.dimension}`);
  }
  if (existing.metric !== input.metric) {
    mismatches.push(`metric ${existing.metric} != ${input.metric}`);
  }
  if (existing.cloud !== input.cloud) {
    mismatches.push(`cloud ${existing.cloud} != ${input.cloud}`);
  }
  if (existing.region !== input.region) {
    mismatches.push(`region ${existing.region} != ${input.region}`);
  }
  return mismatches;
}

// --- Default SDK-backed port ---------------------------------------------

/** Default factory: constructs the real `Pinecone` client with vendor retries off. */
const defaultCreateClient: PineconeCreateClient = (config) =>
  // The real `Pinecone` satisfies the methods `PineconeSdk` names; its generated
  // models don't line up structurally, so we assert the seam here — the one
  // place the concrete SDK meets the port.
  new Pinecone({ apiKey: config.apiKey, maxRetries: config.maxRetries }) as unknown as PineconeSdk;

/**
 * Default Pinecone port backed by `@pinecone-database/pinecone`.
 * `PINECONE_API_KEY` is read lazily on the first port call (never at import),
 * and the SDK is constructed with `maxRetries: 0` so the durable task retry is
 * the single source of truth (ADR-0005, ADR-0007). Data-plane calls resolve the
 * index host via `describeIndex` before targeting `sdk.index({ host })`.
 */
export function pineconeSdkPort(options: PineconeSdkPortOptions = {}): PineconePort {
  const env = options.env ?? process.env;
  const createClient = options.createClient ?? defaultCreateClient;
  let sdk: PineconeSdk | undefined;
  const getSdk = (): PineconeSdk => {
    if (!sdk) {
      const apiKey = env.PINECONE_API_KEY;
      if (!apiKey) {
        throw new Error(
          "PINECONE_API_KEY is not set. Pinecone tasks read it lazily on first use; set it in the environment.",
        );
      }
      sdk = createClient({ apiKey, maxRetries: 0 });
    }
    return sdk;
  };

  const dataIndex = async (indexName: string): Promise<PineconeSdkDataIndex> => {
    const model = await getSdk().describeIndex(indexName);
    return getSdk().index({ host: model.host });
  };

  return {
    async ensureIndex(input) {
      try {
        const existing = toIndexDTO(await getSdk().describeIndex(input.name));
        const mismatches = immutableMismatches(existing, input);
        if (mismatches.length > 0) {
          throw new Error(
            `Pinecone index "${input.name}" exists with incompatible immutable settings: ${mismatches.join(", ")}`,
          );
        }
        return existing;
      } catch (err) {
        if (!isNotFound(err)) throw err;
      }
      await getSdk().createIndex({
        name: input.name,
        dimension: input.dimension,
        metric: input.metric,
        spec: { serverless: { cloud: input.cloud, region: input.region } },
        ...(input.deletionProtection ? { deletionProtection: input.deletionProtection } : {}),
        ...(input.tags ? { tags: input.tags } : {}),
      });
      return toIndexDTO(await getSdk().describeIndex(input.name));
    },

    async describeIndex(name) {
      return toIndexDTO(await getSdk().describeIndex(name));
    },

    async deleteIndex(name) {
      try {
        await getSdk().deleteIndex(name);
      } catch (err) {
        if (!isAbsentOrTerminal(err)) throw err;
      }
    },

    async createNamespace(input) {
      const index = await dataIndex(input.indexName);
      try {
        return toNamespaceDTO(
          await index.createNamespace({
            name: input.name,
            ...(input.schema ? { schema: input.schema } : {}),
          }),
        );
      } catch (err) {
        // A same-name create race is recoverable: read it back so the
        // find-or-create retry converges instead of failing (ADR-0005).
        if (isConflict(err)) {
          return toNamespaceDTO(await index.describeNamespace(input.name));
        }
        throw err;
      }
    },

    async listNamespaces(input) {
      const index = await dataIndex(input.indexName);
      const resp = await index.listNamespaces({
        ...(input.limit !== undefined ? { limit: input.limit } : {}),
        ...(input.paginationToken ? { paginationToken: input.paginationToken } : {}),
        ...(input.prefix ? { prefix: input.prefix } : {}),
      });
      const result: ListNamespacesResult = {
        namespaces: (resp.namespaces ?? []).map(toNamespaceDTO),
        nextPaginationToken: resp.pagination?.next ?? null,
        totalCount: typeof resp.totalCount === "number" ? resp.totalCount : null,
      };
      enforceResultBytes(result, "pinecone.listNamespaces");
      return result;
    },

    async deleteNamespace(indexName, name) {
      const index = await dataIndex(indexName);
      try {
        await index.deleteNamespace(name);
      } catch (err) {
        if (!isAbsentOrTerminal(err)) throw err;
      }
    },

    async upsertVectors(input) {
      const index = await dataIndex(input.indexName);
      await index.upsert({
        records: input.vectors.map(toSdkRecord),
        ...(input.namespace ? { namespace: input.namespace } : {}),
      });
      return input.vectors.length;
    },

    async fetchVectors(input) {
      const index = await dataIndex(input.indexName);
      const resp = await index.fetch({
        ids: input.ids,
        ...(input.namespace ? { namespace: input.namespace } : {}),
      });
      const vectors: FetchVectorsResult["vectors"] = {};
      for (const [id, rec] of Object.entries(resp.records)) {
        vectors[id] = fromSdkRecord(rec);
      }
      const result: FetchVectorsResult = {
        namespace: resp.namespace ?? input.namespace ?? "",
        vectors,
      };
      enforceResultBytes(result, "pinecone.fetchVectors");
      return result;
    },

    async deleteVectors(input) {
      const index = await dataIndex(input.indexName);
      const namespace = input.namespace;
      try {
        if ("ids" in input) {
          await index.deleteMany({ ids: input.ids, ...(namespace ? { namespace } : {}) });
        } else if ("filter" in input) {
          await index.deleteMany({ filter: input.filter, ...(namespace ? { namespace } : {}) });
        } else {
          await index.deleteAll({ ...(namespace ? { namespace } : {}) });
        }
      } catch (err) {
        if (!isAbsentOrTerminal(err)) throw err;
      }
    },

    async search(input) {
      const index = await dataIndex(input.indexName);
      const resp = await index.query({
        topK: input.topK,
        ...("vector" in input ? { vector: input.vector } : { id: input.id }),
        ...(input.filter ? { filter: input.filter } : {}),
        ...(input.includeValues !== undefined ? { includeValues: input.includeValues } : {}),
        ...(input.includeMetadata !== undefined ? { includeMetadata: input.includeMetadata } : {}),
        ...(input.namespace ? { namespace: input.namespace } : {}),
      });
      const result: SearchResult = {
        namespace: resp.namespace ?? input.namespace ?? "",
        matches: (resp.matches ?? []).map(toSearchMatch),
      };
      enforceResultBytes(result, "pinecone.search");
      return result;
    },

    async startImport(input) {
      const index = await dataIndex(input.indexName);
      const resp = await index.startImport({
        uri: input.uri,
        ...(input.errorMode ? { errorMode: input.errorMode } : {}),
        ...(input.integration ? { integration: input.integration } : {}),
      });
      return {
        id: resp.id ?? "",
        uri: input.uri,
        status: "Pending",
        createdAt: null,
        finishedAt: null,
        percentComplete: null,
        error: null,
      };
    },

    async getImport(indexName, importId) {
      const index = await dataIndex(indexName);
      return toImportDTO(await index.describeImport(importId), importId);
    },

    async cancelImport(indexName, importId) {
      const index = await dataIndex(indexName);
      try {
        await index.cancelImport(importId);
      } catch (err) {
        if (!isAbsentOrTerminal(err)) throw err;
      }
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: PineconeDeps = { pinecone: pineconeSdkPort() };
