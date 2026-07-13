import { throwIfNotOk, type FetchLike } from "@render-lab/tasks-core";
import type {
  BulkJob,
  BulkJobKind,
  BulkJobRef,
  BulkResults,
  BulkResultType,
  CancelBulkJobInput,
  CreateRecordInput,
  DeleteRecordInput,
  GetBulkJobInput,
  GetBulkResultsInput,
  JsonObject,
  QueryRecordsInput,
  QueryRecordsResult,
  SalesforceRecord,
  SubmitBulkIngestInput,
  SubmitBulkQueryInput,
  UpdateRecordInput,
  UpsertRecordInput,
} from "./types.js";

/**
 * Salesforce responses carry meaningful headers (`Location` on upsert,
 * `Sforce-Locator` / `Sforce-NumberOfRecords` on Bulk query result pages), so
 * this port needs the raw `fetch` response — not just the parsed body that
 * `createHttpClient` returns. We widen the shared {@link FetchLike} response
 * with a `headers.get` accessor rather than change `tasks-core` for one vendor.
 */
export type SalesforceFetchLike = (
  ...args: Parameters<FetchLike>
) => Promise<
  Awaited<ReturnType<FetchLike>> & {
    headers: { get(name: string): string | null };
  }
>;

/**
 * The slice of Salesforce REST + Bulk API 2.0 the tasks need. Impls depend on
 * this port so they can be unit-tested with a fake; the default implementation
 * calls Salesforce directly over `fetch` (ADR-0005 — an SDK's own
 * retry/poll/paginate would hide durable-task-visible attempts). Every method
 * returns a JSON-serializable DTO — never a raw Salesforce API response.
 */
export interface SalesforcePort {
  getRecord(object: string, recordId: string, fields?: string[]): Promise<SalesforceRecord>;
  queryRecords(input: QueryRecordsInput): Promise<QueryRecordsResult>;
  createRecord(input: CreateRecordInput): Promise<{ id: string }>;
  updateRecord(input: UpdateRecordInput): Promise<void>;
  upsertRecord(input: UpsertRecordInput): Promise<{ id: string; created: boolean }>;
  deleteRecord(input: DeleteRecordInput): Promise<void>;
  submitBulkIngest(input: SubmitBulkIngestInput): Promise<BulkJobRef>;
  submitBulkQuery(input: SubmitBulkQueryInput): Promise<BulkJobRef>;
  getBulkJob(input: GetBulkJobInput): Promise<BulkJob>;
  getBulkResults(input: GetBulkResultsInput): Promise<BulkResults>;
  cancelBulkJob(input: CancelBulkJobInput): Promise<BulkJobRef>;
}

export interface SalesforceDeps {
  salesforce: SalesforcePort;
}

export interface SalesforceHttpPortOptions {
  fetchImpl?: SalesforceFetchLike;
  env?: NodeJS.ProcessEnv;
}

/** Pinned REST + Bulk API 2.0 path prefix for every call this port makes. */
const API = "/services/data/v67.0";

/** Reject workflow-bound CSV payloads over 4 MB before any network I/O. */
const MAX_INGEST_CSV_BYTES = 4_000_000;

/** getBulkResults defaults, kept below the 4 MB workflow payload ceiling. */
const DEFAULT_MAX_RECORDS = 10_000;
const DEFAULT_MAX_BYTES = 3_500_000;

/** `"ingest"` and `"query"` are the two Bulk API 2.0 job families. */
function jobKindPath(kind: BulkJobKind): string {
  switch (kind) {
    case "ingest":
      return "ingest";
    case "query":
      return "query";
    default: {
      const exhaustive: never = kind;
      return exhaustive;
    }
  }
}

/** Map an ingest result category to its CSV endpoint; query is not an ingest category. */
function ingestResultPath(resultType: BulkResultType): string {
  switch (resultType) {
    case "successful":
      return "successfulResults";
    case "failed":
      return "failedResults";
    case "unprocessed":
      return "unprocessedrecords";
    case "query":
      throw new Error(
        "resultType 'query' is only valid for query jobs; use 'successful', 'failed', or 'unprocessed' for ingest jobs.",
      );
    default: {
      const exhaustive: never = resultType;
      return exhaustive;
    }
  }
}

/** Flatten a raw sObject (strip `attributes` + `Id`) into our JSON-only DTO. */
function toRecord(raw: any, fallbackObject: string): SalesforceRecord {
  const { attributes, Id, ...rest } = raw ?? {};
  return {
    id: raw?.Id ?? raw?.id ?? "",
    object: attributes?.type ?? fallbackObject,
    fields: rest as JsonObject,
  };
}

/** Map a raw Bulk API job-info response into our {@link BulkJob} DTO. */
function toBulkJob(kind: BulkJobKind, raw: any): BulkJob {
  return {
    id: raw?.id ?? "",
    kind,
    state: (raw?.state ?? "Open") as BulkJob["state"],
    object: raw?.object ?? null,
    operation: raw?.operation ?? "",
    createdAt: raw?.createdDate ?? null,
    processedRecords: typeof raw?.numberRecordsProcessed === "number" ? raw.numberRecordsProcessed : 0,
    failedRecords: typeof raw?.numberRecordsFailed === "number" ? raw.numberRecordsFailed : 0,
    errorMessage: raw?.errorMessage ?? null,
  };
}

/**
 * Default Salesforce port backed by direct `fetch` against REST + Bulk API 2.0
 * under `/services/data/v67.0`.
 *
 * `SALESFORCE_INSTANCE_URL` and `SALESFORCE_ACCESS_TOKEN` are read lazily on the
 * first call (never at import), so constructing the port never throws — only the
 * first method call does when a credential is missing (ADR-0007). The access
 * token is resolved before the instance URL so a caller missing both sees the
 * auth error first. A non-2xx response throws so the durable task retry fires
 * (ADR-0005); a `404` on delete and an already-terminal cancel are normalized
 * instead of thrown.
 */
export function salesforceFetchPort(opts: SalesforceHttpPortOptions = {}): SalesforcePort {
  const env = opts.env ?? process.env;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as SalesforceFetchLike);

  const accessToken = (): string => {
    const token = env.SALESFORCE_ACCESS_TOKEN;
    if (!token) {
      throw new Error("SALESFORCE_ACCESS_TOKEN is required for the salesforce.* tasks.");
    }
    return token;
  };

  const instanceUrl = (): string => {
    const url = env.SALESFORCE_INSTANCE_URL;
    if (!url) {
      throw new Error("SALESFORCE_INSTANCE_URL is required for the salesforce.* tasks.");
    }
    return url.replace(/\/+$/, "");
  };

  const authHeaders = (): Record<string, string> => ({
    authorization: `Bearer ${accessToken()}`,
  });

  /**
   * Issue one authenticated request. Auth headers are built first so a missing
   * access token throws before the instance URL is even resolved. `path` is
   * relative to the instance URL (it already carries the `/services/data/...`
   * prefix), including the server-provided relative `nextRecordsUrl`.
   */
  async function request(
    path: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<Awaited<ReturnType<SalesforceFetchLike>>> {
    const headers = { ...authHeaders(), ...(init?.headers ?? {}) };
    const url = `${instanceUrl()}${path}`;
    return doFetch(url, {
      method: init?.method ?? "GET",
      headers,
      ...(init?.body !== undefined ? { body: init.body } : {}),
    });
  }

  async function callJson(
    path: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
    label = "Salesforce API",
  ): Promise<any> {
    const res = await request(path, init);
    await throwIfNotOk(res, `${label} ${path}`);
    return res.json();
  }

  return {
    async getRecord(object, recordId, fields) {
      const query = fields && fields.length > 0 ? `?fields=${fields.join(",")}` : "";
      const data = await callJson(`${API}/sobjects/${object}/${recordId}${query}`);
      return toRecord(data, object);
    },

    async queryRecords(input) {
      const hasSoql = input.soql != null;
      const hasCursor = input.nextRecordsUrl != null;
      if (hasSoql === hasCursor) {
        throw new Error("queryRecords requires exactly one of 'soql' or 'nextRecordsUrl'.");
      }
      const path = hasCursor
        ? (input.nextRecordsUrl as string)
        : `${API}/query?q=${encodeURIComponent(input.soql as string)}`;
      const data = await callJson(path);
      const rawRecords: any[] = Array.isArray(data?.records) ? data.records : [];
      return {
        records: rawRecords.map((raw) => toRecord(raw, raw?.attributes?.type ?? "")),
        totalSize: typeof data?.totalSize === "number" ? data.totalSize : rawRecords.length,
        done: data?.done !== false,
        nextRecordsUrl: data?.nextRecordsUrl ?? null,
      };
    },

    async createRecord(input) {
      const data = await callJson(`${API}/sobjects/${input.object}`, {
        method: "POST",
        body: JSON.stringify(input.fields),
      });
      return { id: data?.id ?? "" };
    },

    async updateRecord(input) {
      const res = await request(`${API}/sobjects/${input.object}/${input.recordId}`, {
        method: "PATCH",
        body: JSON.stringify(input.fields),
      });
      await throwIfNotOk(res, `Salesforce API /sobjects/${input.object}/${input.recordId}`);
    },

    async upsertRecord(input) {
      const path = `${API}/sobjects/${input.object}/${input.externalIdField}/${encodeURIComponent(
        input.externalId,
      )}`;
      const res = await request(path, {
        method: "PATCH",
        body: JSON.stringify(input.fields),
      });
      await throwIfNotOk(res, `Salesforce API ${path}`);
      const created = res.status === 201;
      let id = "";
      if (res.status !== 204) {
        const body = await res.json().catch(() => null);
        id = body?.id ?? "";
      }
      if (!id) {
        const location = res.headers.get("Location");
        if (location) id = location.split("/").filter(Boolean).pop() ?? "";
      }
      return { id, created };
    },

    async deleteRecord(input) {
      const path = `${API}/sobjects/${input.object}/${input.recordId}`;
      const res = await request(path, { method: "DELETE" });
      // 404 means the record is already gone — a replayed delete converges.
      if (res.status === 404) return;
      await throwIfNotOk(res, `Salesforce API ${path}`);
    },

    async submitBulkIngest(input) {
      if (Buffer.byteLength(input.csv, "utf8") > MAX_INGEST_CSV_BYTES) {
        throw new Error(
          `Salesforce bulk ingest CSV exceeds ${MAX_INGEST_CSV_BYTES} bytes. Split the CSV into smaller batches.`,
        );
      }
      const created = await callJson(`${API}/jobs/ingest`, {
        method: "POST",
        body: JSON.stringify({
          object: input.object,
          operation: input.operation,
          contentType: "CSV",
          ...(input.externalIdFieldName !== undefined
            ? { externalIdFieldName: input.externalIdFieldName }
            : {}),
          ...(input.lineEnding !== undefined ? { lineEnding: input.lineEnding } : {}),
          ...(input.columnDelimiter !== undefined
            ? { columnDelimiter: input.columnDelimiter }
            : {}),
        }),
      });
      const jobId = created?.id ?? "";
      try {
        const uploadPath = `${API}/jobs/ingest/${jobId}/batches`;
        const uploadRes = await request(uploadPath, {
          method: "PUT",
          headers: { "content-type": "text/csv" },
          body: input.csv,
        });
        await throwIfNotOk(uploadRes, `Salesforce API ${uploadPath}`);
        const closed = await callJson(`${API}/jobs/ingest/${jobId}`, {
          method: "PATCH",
          body: JSON.stringify({ state: "UploadComplete" }),
        });
        return {
          id: jobId,
          kind: "ingest",
          state: (closed?.state ?? "UploadComplete") as BulkJobRef["state"],
        };
      } catch (cause) {
        throw new Error(
          `Salesforce bulk ingest job ${jobId} was created but its upload or close step failed; inspect or abort it with jobId ${jobId}.`,
          { cause },
        );
      }
    },

    async submitBulkQuery(input) {
      const data = await callJson(`${API}/jobs/query`, {
        method: "POST",
        body: JSON.stringify({
          operation: input.operation ?? "query",
          query: input.soql,
          contentType: "CSV",
          ...(input.columnDelimiter !== undefined
            ? { columnDelimiter: input.columnDelimiter }
            : {}),
          ...(input.lineEnding !== undefined ? { lineEnding: input.lineEnding } : {}),
        }),
      });
      return {
        id: data?.id ?? "",
        kind: "query",
        state: (data?.state ?? "UploadComplete") as BulkJobRef["state"],
      };
    },

    async getBulkJob(input) {
      const data = await callJson(`${API}/jobs/${jobKindPath(input.kind)}/${input.jobId}`);
      return toBulkJob(input.kind, data);
    },

    async getBulkResults(input) {
      const maxRecords = input.maxRecords ?? DEFAULT_MAX_RECORDS;
      const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;

      let path: string;
      let expectLocator: boolean;
      if (input.kind === "query") {
        const params = new URLSearchParams({ maxRecords: String(maxRecords) });
        if (input.locator) params.set("locator", input.locator);
        path = `${API}/jobs/query/${input.jobId}/results?${params.toString()}`;
        expectLocator = true;
      } else {
        path = `${API}/jobs/ingest/${input.jobId}/${ingestResultPath(input.resultType)}`;
        expectLocator = false;
      }

      const res = await request(path);
      await throwIfNotOk(res, `Salesforce API ${path}`);
      const csv = await res.text();
      const byteCount = Buffer.byteLength(csv, "utf8");
      if (byteCount > maxBytes) {
        throw new Error(
          `Salesforce bulk results are ${byteCount} bytes, exceeding maxBytes ${maxBytes}. Lower maxRecords and page with the returned locator.`,
        );
      }

      let nextLocator: string | null = null;
      let recordCount: number | null = null;
      if (expectLocator) {
        const locator = res.headers.get("Sforce-Locator");
        nextLocator = locator && locator !== "null" ? locator : null;
        const count = res.headers.get("Sforce-NumberOfRecords");
        recordCount = count != null ? Number(count) : null;
      }

      return {
        jobId: input.jobId,
        resultType: input.resultType,
        csv,
        nextLocator,
        recordCount,
        byteCount,
      };
    },

    async cancelBulkJob(input) {
      const path = `${API}/jobs/${jobKindPath(input.kind)}/${input.jobId}`;
      const res = await request(path, {
        method: "PATCH",
        body: JSON.stringify({ state: "Aborted" }),
      });
      // 404 means the job is gone/already terminal — a replayed cancel converges.
      if (res.status === 404) {
        return { id: input.jobId, kind: input.kind, state: "Aborted" };
      }
      await throwIfNotOk(res, `Salesforce API ${path}`);
      const data = await res.json().catch(() => null);
      return {
        id: data?.id ?? input.jobId,
        kind: input.kind,
        state: (data?.state ?? "Aborted") as BulkJobRef["state"],
      };
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: SalesforceDeps = { salesforce: salesforceFetchPort() };
