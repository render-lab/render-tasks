import { describe, expect, it, vi } from "vitest";
import type { FetchLike } from "@render-lab/tasks-core";
import { snowflakeFetchPort } from "../src/client.js";

const UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

/** Build a `FetchLike` response whose body is read via `text()`. */
function jsonResponse(status: number, payload: unknown) {
  const text = JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  };
}

/** A fetch mock returning the same response for every call, typed as `FetchLike`. */
function mockFetch(status: number, payload: unknown) {
  return vi.fn(async (_url: string, _init?: any) =>
    jsonResponse(status, payload),
  ) as unknown as FetchLike & { mock: { calls: [string, any][] } };
}

describe("snowflakeFetchPort", () => {
  it("reads the account URL and token lazily on first call", async () => {
    const fetchImpl = mockFetch(202, { statementHandle: "h1" });
    const env: NodeJS.ProcessEnv = {};
    const port = snowflakeFetchPort({ fetchImpl, env });

    await expect(
      port.submit({ statement: "select 1", requestId: UUID }, { async: true }),
    ).rejects.toThrow("SNOWFLAKE_ACCOUNT_URL");

    env.SNOWFLAKE_ACCOUNT_URL = "https://acme.snowflakecomputing.com";
    await expect(
      port.submit({ statement: "select 1", requestId: UUID }, { async: true }),
    ).rejects.toThrow("SNOWFLAKE_TOKEN");

    expect(fetchImpl.mock.calls).toHaveLength(0);
  });

  it("rejects a non-UUID request id before any network I/O", async () => {
    const fetchImpl = mockFetch(200, {});
    const port = snowflakeFetchPort({
      fetchImpl,
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
        SNOWFLAKE_TOKEN: "tok",
      },
    });
    await expect(
      port.submit({ statement: "select 1", requestId: "not-a-uuid" }, { async: true }),
    ).rejects.toThrow("must be a UUID");
    expect(fetchImpl.mock.calls).toHaveLength(0);
  });

  it("sends bearer auth, the token type, request identity, and an async body", async () => {
    const fetchImpl = mockFetch(202, { statementHandle: "h-async", message: "in progress" });
    const port = snowflakeFetchPort({
      fetchImpl,
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com/",
        SNOWFLAKE_TOKEN: "tok",
        SNOWFLAKE_TOKEN_TYPE: "PROGRAMMATIC_ACCESS_TOKEN",
        SNOWFLAKE_WAREHOUSE: "WH",
      },
    });

    const result = await port.submit(
      {
        statement: "insert into t values (1)",
        requestId: UUID,
        timeoutSeconds: 30,
        bindings: [
          { type: "FIXED", value: "1" },
          { type: "TEXT", value: null },
        ],
      },
      { async: true },
    );

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(
      `https://acme.snowflakecomputing.com/api/v2/statements?requestId=${UUID}&retry=true`,
    );
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe("Bearer tok");
    expect(init.headers["x-snowflake-authorization-token-type"]).toBe(
      "PROGRAMMATIC_ACCESS_TOKEN",
    );
    const body = JSON.parse(init.body);
    expect(body.async).toBe(true);
    expect(body.timeout).toBe(30);
    expect(body.warehouse).toBe("WH");
    expect(body.bindings).toEqual({
      "1": { type: "FIXED", value: "1" },
      "2": { type: "TEXT", value: null },
    });
    expect(result).toEqual({
      statementHandle: "h-async",
      requestId: UUID,
      status: "running",
      affectedRows: null,
    });
  });

  it("defaults the token type to OAUTH and sends MULTI_STATEMENT_COUNT", async () => {
    const fetchImpl = mockFetch(200, {
      statementHandle: "h0",
      statementHandles: ["h1", "h2"],
    });
    const port = snowflakeFetchPort({
      fetchImpl,
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
        SNOWFLAKE_TOKEN: "tok",
      },
    });

    const result = await port.submit(
      { statement: "select 1;\nselect 2", requestId: UUID },
      { async: false, multiStatementCount: 2 },
    );

    const [, init] = fetchImpl.mock.calls[0]!;
    expect(init.headers["x-snowflake-authorization-token-type"]).toBe("OAUTH");
    const body = JSON.parse(init.body);
    expect(body.parameters).toEqual({ MULTI_STATEMENT_COUNT: 2 });
    expect(result).toEqual({
      statementHandle: "h0",
      requestId: UUID,
      statementHandles: ["h1", "h2"],
    });
  });

  it("preserves every synchronous result cell as string or null", async () => {
    const payload = {
      statementHandle: "h-sync",
      resultSetMetaData: {
        rowType: [
          { name: "BIG", type: "fixed", nullable: false, precision: 38, scale: 0 },
          { name: "DEC", type: "fixed", nullable: true, precision: 10, scale: 4 },
          { name: "TS", type: "timestamp_ntz", nullable: true },
        ],
        partitionInfo: [{ rowCount: 1, uncompressedSize: 128 }],
      },
      data: [["9007199254740993", "123.4500", "2026-07-13 08:00:00.000", null]],
    };
    const fetchImpl = mockFetch(200, payload);
    const port = snowflakeFetchPort({
      fetchImpl,
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
        SNOWFLAKE_TOKEN: "tok",
      },
    });

    const result = await port.submit(
      { statement: "select 9007199254740993::number(38,0)", requestId: UUID },
      { async: false },
    );

    expect(result).toEqual({
      statementHandle: "h-sync",
      requestId: UUID,
      status: "succeeded",
      partition: 0,
      columns: [
        { name: "BIG", type: "fixed", nullable: false, precision: 38, scale: 0 },
        { name: "DEC", type: "fixed", nullable: true, precision: 10, scale: 4 },
        { name: "TS", type: "timestamp_ntz", nullable: true, precision: null, scale: null },
      ],
      rows: [["9007199254740993", "123.4500", "2026-07-13 08:00:00.000", null]],
      partitions: [{ index: 0, rowCount: 1, uncompressedSize: 128 }],
    });
  });

  it("sends the explicit partition and request id when fetching results", async () => {
    const payload = {
      resultSetMetaData: {
        rowType: [{ name: "C", type: "text", nullable: true }],
        partitionInfo: [
          { rowCount: 2, uncompressedSize: 10 },
          { rowCount: 3, uncompressedSize: 20 },
        ],
      },
      data: [["a"], [null]],
    };
    const fetchImpl = mockFetch(200, payload);
    const port = snowflakeFetchPort({
      fetchImpl,
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
        SNOWFLAKE_TOKEN: "tok",
      },
    });

    const result = await port.results({ statementHandle: "h1", requestId: UUID, partition: 1 });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(init.method).toBe("GET");
    expect(url).toBe(
      `https://acme.snowflakecomputing.com/api/v2/statements/h1?partition=1&requestId=${UUID}`,
    );
    expect(result.partition).toBe(1);
    expect(result.rows).toEqual([["a"], [null]]);
    expect(result.partitions).toHaveLength(2);
  });

  it("rejects a result partition larger than maxBytes with partition guidance", async () => {
    const payload = {
      resultSetMetaData: { rowType: [], partitionInfo: [] },
      data: [["x".repeat(200)]],
    };
    const fetchImpl = mockFetch(200, payload);
    const port = snowflakeFetchPort({
      fetchImpl,
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
        SNOWFLAKE_TOKEN: "tok",
      },
    });

    await expect(
      port.results({ statementHandle: "h1", requestId: UUID, maxBytes: 10 }),
    ).rejects.toThrow(/exceeding maxBytes 10.*smaller partition/s);
  });

  it("maps statement status codes to running, succeeded, and failed", async () => {
    const env = {
      SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
      SNOWFLAKE_TOKEN: "tok",
    };

    const running = snowflakeFetchPort({ fetchImpl: mockFetch(202, { code: "333334" }), env });
    await expect(running.status({ statementHandle: "h1", requestId: UUID })).resolves.toEqual({
      statementHandle: "h1",
      requestId: UUID,
      status: "running",
      code: "333334",
      message: null,
    });

    const succeeded = snowflakeFetchPort({ fetchImpl: mockFetch(200, {}), env });
    await expect(succeeded.status({ statementHandle: "h1", requestId: UUID })).resolves.toEqual({
      statementHandle: "h1",
      requestId: UUID,
      status: "succeeded",
      code: null,
      message: null,
    });

    const failed = snowflakeFetchPort({
      fetchImpl: mockFetch(422, { code: "002003", message: "does not exist" }),
      env,
    });
    await expect(failed.status({ statementHandle: "h1", requestId: UUID })).resolves.toEqual({
      statementHandle: "h1",
      requestId: UUID,
      status: "failed",
      code: "002003",
      message: "does not exist",
    });

    const canceled = snowflakeFetchPort({
      fetchImpl: mockFetch(422, { code: "000604", message: "canceled" }),
      env,
    });
    await expect(canceled.status({ statementHandle: "h1", requestId: UUID })).resolves.toMatchObject(
      { status: "canceled" },
    );
  });

  it("cancels via DELETE carrying the request id and normalizes already-terminal", async () => {
    const fetchImpl = mockFetch(200, {});
    const port = snowflakeFetchPort({
      fetchImpl,
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
        SNOWFLAKE_TOKEN: "tok",
      },
    });

    const result = await port.cancel({ statementHandle: "h1", requestId: UUID });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(init.method).toBe("DELETE");
    expect(url).toBe(
      `https://acme.snowflakecomputing.com/api/v2/statements/h1/cancel?requestId=${UUID}`,
    );
    expect(result).toEqual({ statementHandle: "h1", requestId: UUID, canceled: true });

    const terminal = snowflakeFetchPort({
      fetchImpl: mockFetch(404, {}),
      env: {
        SNOWFLAKE_ACCOUNT_URL: "https://acme.snowflakecomputing.com",
        SNOWFLAKE_TOKEN: "tok",
      },
    });
    await expect(terminal.cancel({ statementHandle: "h1", requestId: UUID })).resolves.toEqual({
      statementHandle: "h1",
      requestId: UUID,
      canceled: true,
    });
  });
});
