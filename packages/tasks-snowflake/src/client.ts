import { throwIfNotOk, type FetchLike } from "@render-lab/tasks-core";
import type {
  CancelStatementInput,
  CancelStatementResult,
  ExecuteManyResult,
  ExecuteResult,
  GetStatementResultsInput,
  GetStatementStatusInput,
  SnowflakeBinding,
  SnowflakeColumn,
  SnowflakePartition,
  SnowflakeTokenType,
  StatementInput,
  StatementResult,
  StatementStatus,
  StatementStatusResult,
} from "./types.js";

export type { FetchLike };

const STATEMENTS_PATH = "/api/v2/statements";
const DEFAULT_TIMEOUT_SECONDS = 45;
const DEFAULT_MAX_BYTES = 3_500_000;

/**
 * UUID v1–v5 shape. Snowflake requires a caller-generated request ID per
 * submission; validating it before any network I/O turns a malformed ID into
 * a clear caller error instead of an opaque 4xx after the round trip.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Token types Snowflake accepts for the `X-Snowflake-Authorization-Token-Type` header. */
const TOKEN_TYPES: readonly SnowflakeTokenType[] = [
  "OAUTH",
  "KEYPAIR_JWT",
  "PROGRAMMATIC_ACCESS_TOKEN",
];

/**
 * Snowflake SQL API error codes that mean "the statement is no longer
 * running" when returned from a cancel or status read. `000604` /`604` is the
 * user-canceled code; a cancel that races an already-terminal statement
 * converges to the same "not running" goal, so it is normalized rather than
 * thrown (ADR-0005 — replay-safe convergent operation).
 */
const CANCEL_CODES = new Set(["000604", "604"]);

/**
 * The slice of the Snowflake SQL API v2 the tasks need. Impls depend on this
 * port so they can be unit-tested with a fake; the default implementation
 * calls Snowflake directly over `fetch` to keep the asynchronous statement
 * stages (submit → status → results → cancel) observable, rather than hidden
 * behind a connection-oriented driver. Every method returns a
 * JSON-serializable DTO — never a raw SQL API response.
 */
export interface SnowflakePort {
  submit(
    input: StatementInput,
    options: { async: boolean; multiStatementCount?: number },
  ): Promise<ExecuteResult | StatementResult | ExecuteManyResult>;
  status(input: GetStatementStatusInput): Promise<StatementStatusResult>;
  results(input: GetStatementResultsInput): Promise<StatementResult>;
  cancel(input: CancelStatementInput): Promise<CancelStatementResult>;
}

export interface SnowflakeDeps {
  snowflake: SnowflakePort;
}

export interface SnowflakeHttpPortOptions {
  fetchImpl?: FetchLike;
  env?: NodeJS.ProcessEnv;
}

function assertRequestId(requestId: string): void {
  if (!UUID_RE.test(requestId)) {
    throw new Error(
      `Snowflake requestId must be a UUID for replay-safe submission; received "${requestId}".`,
    );
  }
}

/** Snowflake keys bindings by their 1-based position as string keys ("1", "2", …). */
function keyBindings(
  bindings: SnowflakeBinding[] | undefined,
): Record<string, SnowflakeBinding> | undefined {
  if (!bindings || bindings.length === 0) return undefined;
  const out: Record<string, SnowflakeBinding> = {};
  bindings.forEach((binding, index) => {
    out[String(index + 1)] = binding;
  });
  return out;
}

/** Map the SQL API `resultSetMetaData` + `data` payload into our JSON DTO shape. */
function mapResultSet(payload: any): {
  columns: SnowflakeColumn[];
  rows: (string | null)[][];
  partitions: SnowflakePartition[];
} {
  const meta = payload?.resultSetMetaData ?? {};
  const rowType: any[] = Array.isArray(meta.rowType) ? meta.rowType : [];
  const columns: SnowflakeColumn[] = rowType.map((column) => ({
    name: column?.name ?? "",
    type: column?.type ?? "",
    nullable: column?.nullable ?? true,
    precision: typeof column?.precision === "number" ? column.precision : null,
    scale: typeof column?.scale === "number" ? column.scale : null,
  }));
  const partitionInfo: any[] = Array.isArray(meta.partitionInfo) ? meta.partitionInfo : [];
  const partitions: SnowflakePartition[] = partitionInfo.map((partition, index) => ({
    index,
    rowCount: typeof partition?.rowCount === "number" ? partition.rowCount : 0,
    uncompressedSize:
      typeof partition?.uncompressedSize === "number" ? partition.uncompressedSize : 0,
  }));
  const data: any[] = Array.isArray(payload?.data) ? payload.data : [];
  // Preserve every cell exactly as the SQL API returns it: a string or null.
  // Never `Number(cell)` — that loses precision on wide FIXED/NUMBER values.
  const rows: (string | null)[][] = data.map((row) =>
    (Array.isArray(row) ? row : []).map((cell) =>
      cell === null || cell === undefined ? null : typeof cell === "string" ? cell : String(cell),
    ),
  );
  return { columns, rows, partitions };
}

/**
 * Default Snowflake port backed by direct `fetch` against the SQL API v2
 * (`https://<account>.snowflakecomputing.com/api/v2/statements`).
 *
 * Credentials are read lazily inside each call (never at import), so
 * constructing the port never throws — only the first call does when
 * `SNOWFLAKE_ACCOUNT_URL` or `SNOWFLAKE_TOKEN` is missing (ADR-0007). The port
 * neither generates key-pair JWTs nor refreshes OAuth tokens: the caller
 * supplies a ready OAuth token, key-pair JWT, or programmatic access token and
 * selects its kind with `SNOWFLAKE_TOKEN_TYPE`.
 */
export function snowflakeFetchPort(opts: SnowflakeHttpPortOptions = {}): SnowflakePort {
  const env = opts.env ?? process.env;
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);

  const base = (): string => {
    const url = env.SNOWFLAKE_ACCOUNT_URL;
    if (!url) {
      throw new Error("SNOWFLAKE_ACCOUNT_URL is required for the snowflake.* tasks.");
    }
    return url.replace(/\/+$/, "");
  };

  const token = (): string => {
    const value = env.SNOWFLAKE_TOKEN;
    if (!value) {
      throw new Error("SNOWFLAKE_TOKEN is required for the snowflake.* tasks.");
    }
    return value;
  };

  const tokenType = (): SnowflakeTokenType => {
    const raw = env.SNOWFLAKE_TOKEN_TYPE;
    if (raw === undefined || raw === "") return "OAUTH";
    if (!(TOKEN_TYPES as readonly string[]).includes(raw)) {
      throw new Error(
        `SNOWFLAKE_TOKEN_TYPE must be one of ${TOKEN_TYPES.join(", ")}; received "${raw}".`,
      );
    }
    return raw as SnowflakeTokenType;
  };

  const headers = (): Record<string, string> => ({
    authorization: `Bearer ${token()}`,
    "x-snowflake-authorization-token-type": tokenType(),
    "content-type": "application/json",
    accept: "application/json",
    "user-agent": "render-lab-tasks-snowflake/0.1.0",
  });

  const statementUrl = (handle: string, params: Record<string, string>): string => {
    const query = new URLSearchParams(params).toString();
    return `${base()}${STATEMENTS_PATH}/${encodeURIComponent(handle)}?${query}`;
  };

  /** Read the response body once, enforcing an optional UTF-8 byte budget. */
  const parseBody = async (
    res: { text(): Promise<string> },
    maxBytes?: number,
  ): Promise<any> => {
    const text = await res.text();
    if (maxBytes !== undefined) {
      const bytes = Buffer.byteLength(text, "utf8");
      if (bytes > maxBytes) {
        throw new Error(
          `Snowflake result partition is ${bytes} bytes, exceeding maxBytes ${maxBytes}. ` +
            `Request a smaller partition or lower maxBytes.`,
        );
      }
    }
    return text ? JSON.parse(text) : {};
  };

  const buildBody = (
    input: StatementInput,
    options: { async: boolean; multiStatementCount?: number },
  ): Record<string, unknown> => {
    const body: Record<string, unknown> = {
      statement: input.statement,
      timeout: input.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS,
      async: options.async,
    };
    const database = input.database ?? env.SNOWFLAKE_DATABASE;
    const schema = input.schema ?? env.SNOWFLAKE_SCHEMA;
    const warehouse = input.warehouse ?? env.SNOWFLAKE_WAREHOUSE;
    const role = input.role ?? env.SNOWFLAKE_ROLE;
    if (database) body.database = database;
    if (schema) body.schema = schema;
    if (warehouse) body.warehouse = warehouse;
    if (role) body.role = role;
    const bindings = keyBindings(input.bindings);
    if (bindings) body.bindings = bindings;
    if (options.multiStatementCount !== undefined) {
      body.parameters = { MULTI_STATEMENT_COUNT: options.multiStatementCount };
    }
    return body;
  };

  return {
    async submit(input, options) {
      assertRequestId(input.requestId);
      const url = `${base()}${STATEMENTS_PATH}?requestId=${encodeURIComponent(
        input.requestId,
      )}&retry=true`;
      const res = await doFetch(url, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(buildBody(input, options)),
      });
      if (res.status === 200 || res.status === 202) {
        const payload = await parseBody(res);
        const statementHandle: string =
          payload?.statementHandle ??
          (Array.isArray(payload?.statementHandles) ? payload.statementHandles[0] : undefined) ??
          "";
        if (options.multiStatementCount !== undefined) {
          const result: ExecuteManyResult = {
            statementHandle,
            requestId: input.requestId,
            statementHandles: Array.isArray(payload?.statementHandles)
              ? payload.statementHandles
              : statementHandle
                ? [statementHandle]
                : [],
          };
          return result;
        }
        if (res.status === 202) {
          const running: ExecuteResult = {
            statementHandle,
            requestId: input.requestId,
            status: "running",
            affectedRows: null,
          };
          return running;
        }
        const result: StatementResult = {
          statementHandle,
          requestId: input.requestId,
          status: "succeeded",
          partition: 0,
          ...mapResultSet(payload),
        };
        return result;
      }
      if (res.status === 422) {
        const payload = await parseBody(res);
        throw new Error(
          `Snowflake statement failed (${payload?.code ?? "unknown"}): ${
            payload?.message ?? ""
          }`.trim(),
        );
      }
      await throwIfNotOk(res, `Snowflake API POST ${STATEMENTS_PATH}`);
      throw new Error(`Snowflake API POST ${STATEMENTS_PATH}: unexpected status ${res.status}`);
    },

    async status(input) {
      assertRequestId(input.requestId);
      const url = statementUrl(input.statementHandle, { requestId: input.requestId });
      const res = await doFetch(url, { method: "GET", headers: headers() });
      const ref = { statementHandle: input.statementHandle, requestId: input.requestId };
      if (res.status === 200) {
        return { ...ref, status: "succeeded", code: null, message: null };
      }
      if (res.status === 202) {
        const payload = await parseBody(res);
        return {
          ...ref,
          status: "running",
          code: payload?.code ?? null,
          message: payload?.message ?? null,
        };
      }
      if (res.status === 422) {
        const payload = await parseBody(res);
        const status: StatementStatus = CANCEL_CODES.has(String(payload?.code ?? ""))
          ? "canceled"
          : "failed";
        return {
          ...ref,
          status,
          code: payload?.code ?? null,
          message: payload?.message ?? null,
        };
      }
      await throwIfNotOk(res, `Snowflake API GET ${STATEMENTS_PATH}/${input.statementHandle}`);
      throw new Error(
        `Snowflake API GET ${STATEMENTS_PATH}/${input.statementHandle}: unexpected status ${res.status}`,
      );
    },

    async results(input) {
      assertRequestId(input.requestId);
      const partition = input.partition ?? 0;
      const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;
      const url = statementUrl(input.statementHandle, {
        partition: String(partition),
        requestId: input.requestId,
      });
      const res = await doFetch(url, { method: "GET", headers: headers() });
      if (res.status === 202) {
        throw new Error(
          `Snowflake statement ${input.statementHandle} is still running; ` +
            `await completion before fetching results.`,
        );
      }
      if (res.status === 422) {
        const payload = await parseBody(res);
        throw new Error(
          `Snowflake statement ${input.statementHandle} did not succeed (${
            payload?.code ?? "unknown"
          }): ${payload?.message ?? ""}`.trim(),
        );
      }
      if (res.status !== 200) {
        await throwIfNotOk(res, `Snowflake API GET ${STATEMENTS_PATH}/${input.statementHandle}`);
        throw new Error(
          `Snowflake API GET ${STATEMENTS_PATH}/${input.statementHandle}: unexpected status ${res.status}`,
        );
      }
      const payload = await parseBody(res, maxBytes);
      const result: StatementResult = {
        statementHandle: input.statementHandle,
        requestId: input.requestId,
        status: "succeeded",
        partition,
        ...mapResultSet(payload),
      };
      return result;
    },

    async cancel(input) {
      assertRequestId(input.requestId);
      const query = new URLSearchParams({ requestId: input.requestId }).toString();
      const url = `${base()}${STATEMENTS_PATH}/${encodeURIComponent(
        input.statementHandle,
      )}/cancel?${query}`;
      const res = await doFetch(url, { method: "DELETE", headers: headers() });
      const result: CancelStatementResult = {
        statementHandle: input.statementHandle,
        requestId: input.requestId,
        canceled: true,
      };
      // A 404 (unknown handle) or 422 (already terminal) means the statement
      // is no longer running — the cancel goal is already met, so converge
      // instead of throwing (ADR-0005 — replay-safe repeated cancel).
      if (res.status === 404 || res.status === 422) {
        return result;
      }
      if (res.status !== 200) {
        await throwIfNotOk(res, `Snowflake API DELETE ${STATEMENTS_PATH}/${input.statementHandle}`);
      }
      return result;
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: SnowflakeDeps = { snowflake: snowflakeFetchPort() };
