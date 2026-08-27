import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { queryImpl } from "../src/query.js";
import { executeImpl } from "../src/execute.js";
import { insertRowsImpl } from "../src/insertRows.js";
import { executeManyImpl } from "../src/executeMany.js";
import { submitStatementImpl } from "../src/submitStatement.js";
import { getStatementStatusImpl } from "../src/getStatementStatus.js";
import { awaitStatementImpl } from "../src/awaitStatement.js";
import { getStatementResultsImpl } from "../src/getStatementResults.js";
import { cancelStatementImpl } from "../src/cancelStatement.js";
import type { SnowflakeDeps, SnowflakePort } from "../src/client.js";
import type {
  ExecuteResult,
  StatementResult,
  StatementStatusResult,
} from "../src/types.js";

const UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function statementResult(overrides: Partial<StatementResult> = {}): StatementResult {
  return {
    statementHandle: "h1",
    requestId: UUID,
    status: "succeeded",
    columns: [{ name: "C", type: "text", nullable: true, precision: null, scale: null }],
    rows: [["a"]],
    partitions: [{ index: 0, rowCount: 1, uncompressedSize: 10 }],
    partition: 0,
    ...overrides,
  };
}

function runningResult(): ExecuteResult {
  return {
    statementHandle: "h-running",
    requestId: UUID,
    status: "running",
    affectedRows: null,
  };
}

/** Full SnowflakePort of vi.fn stubs; override only the methods a test drives. */
function stubPort(overrides: Partial<SnowflakePort> = {}): SnowflakePort {
  return {
    submit: vi.fn(async () => statementResult()),
    status: vi.fn(
      async (input): Promise<StatementStatusResult> => ({
        statementHandle: input.statementHandle,
        requestId: input.requestId,
        status: "succeeded",
        code: null,
        message: null,
      }),
    ),
    results: vi.fn(async (input) => statementResult({ ...input })),
    cancel: vi.fn(async (input) => ({
      statementHandle: input.statementHandle,
      requestId: input.requestId,
      canceled: true as const,
    })),
    ...overrides,
  };
}

function deps(overrides: Partial<SnowflakePort> = {}): SnowflakeDeps {
  return { snowflake: stubPort(overrides) };
}

describe("queryImpl", () => {
  it("submits synchronously and returns only bounded completed rows", async () => {
    const submit = vi.fn(async () =>
      statementResult({ rows: [["1"], ["2"], ["3"]] }),
    );
    const result = await queryImpl(
      fakeCtx(),
      { statement: "select n from t", requestId: UUID, maxRows: 2 },
      deps({ submit }),
    );
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ statement: "select n from t", requestId: UUID }),
      { async: false },
    );
    expect(result.rows).toEqual([["1"], ["2"]]);
  });

  it("rejects a running response and points at submitStatement", async () => {
    const submit = vi.fn(async () => runningResult());
    await expect(
      queryImpl(fakeCtx(), { statement: "select 1", requestId: UUID }, deps({ submit })),
    ).rejects.toThrow(/submitStatement/);
  });
});

describe("executeImpl", () => {
  it("returns summed affected rows for a completed DML statement", async () => {
    const submit = vi.fn(async () => statementResult({ rows: [["5"]] }));
    const result = await executeImpl(
      fakeCtx(),
      { statement: "update t set x = 1", requestId: UUID },
      deps({ submit }),
    );
    expect(result).toEqual({
      statementHandle: "h1",
      requestId: UUID,
      status: "succeeded",
      affectedRows: 5,
    });
  });

  it("returns a running handle when the statement did not finish", async () => {
    const submit = vi.fn(async () => runningResult());
    const result = await executeImpl(
      fakeCtx(),
      { statement: "call slow()", requestId: UUID },
      deps({ submit }),
    );
    expect(result).toEqual({
      statementHandle: "h-running",
      requestId: UUID,
      status: "running",
      affectedRows: null,
    });
  });
});

describe("insertRowsImpl", () => {
  it("builds a bind-safe INSERT and reports inserted rows", async () => {
    const submit = vi.fn(async () => statementResult({ rows: [["2"]] }));
    const result = await insertRowsImpl(
      fakeCtx(),
      {
        table: "T",
        columns: ["A", "B"],
        rows: [
          [1, "x"],
          [2, null],
        ],
        requestId: UUID,
        warehouse: "WH",
      },
      deps({ submit }),
    );
    const [body, options] = submit.mock.calls[0]!;
    expect(body.statement).toBe('INSERT INTO "T" ("A", "B") VALUES (?, ?), (?, ?)');
    expect(body.bindings).toEqual([
      { type: "FIXED", value: "1" },
      { type: "TEXT", value: "x" },
      { type: "FIXED", value: "2" },
      { type: "TEXT", value: null },
    ]);
    expect(body.warehouse).toBe("WH");
    expect(options).toEqual({ async: false });
    expect(result).toEqual({ statementHandle: "h1", requestId: UUID, insertedRows: 2 });
  });
});

describe("executeManyImpl", () => {
  it("sends the multi-statement count and returns child handles", async () => {
    const submit = vi.fn(async () => ({
      statementHandle: "h0",
      requestId: UUID,
      statementHandles: ["h1", "h2"],
    }));
    const result = await executeManyImpl(
      fakeCtx(),
      { statements: ["select 1", "select 2"], requestId: UUID },
      deps({ submit }),
    );
    const [body, options] = submit.mock.calls[0]!;
    expect(body.statement).toBe("select 1;\nselect 2");
    expect(options).toEqual({ async: false, multiStatementCount: 2 });
    expect(result.statementHandles).toEqual(["h1", "h2"]);
  });
});

describe("submitStatementImpl", () => {
  it("forces async submission and returns the durable reference", async () => {
    const submit = vi.fn(async () => runningResult());
    const result = await submitStatementImpl(
      fakeCtx(),
      { statement: "select 1", requestId: UUID },
      deps({ submit }),
    );
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ requestId: UUID }),
      { async: true },
    );
    expect(result).toEqual({ statementHandle: "h-running", requestId: UUID });
  });
});

describe("getStatementStatusImpl", () => {
  it("passes both the handle and the request id", async () => {
    const status = vi.fn(
      async (input): Promise<StatementStatusResult> => ({
        statementHandle: input.statementHandle,
        requestId: input.requestId,
        status: "running",
        code: null,
        message: null,
      }),
    );
    const result = await getStatementStatusImpl(
      fakeCtx(),
      { statementHandle: "h9", requestId: UUID },
      deps({ status }),
    );
    expect(status).toHaveBeenCalledWith({ statementHandle: "h9", requestId: UUID });
    expect(result.status).toBe("running");
  });
});

describe("awaitStatementImpl", () => {
  const statusResult = (
    s: StatementStatusResult["status"],
    extra: Partial<StatementStatusResult> = {},
  ): StatementStatusResult => ({
    statementHandle: "h1",
    requestId: UUID,
    status: s,
    code: null,
    message: null,
    ...extra,
  });

  it("returns a succeeded statement", async () => {
    const status = vi.fn(async () => statusResult("succeeded"));
    await expect(
      awaitStatementImpl(fakeCtx(), { statementHandle: "h1", requestId: UUID }, deps({ status })),
    ).resolves.toMatchObject({ status: "succeeded" });
  });

  it("throws a progress error while still running so the poll retries", async () => {
    const status = vi.fn(async () => statusResult("running"));
    await expect(
      awaitStatementImpl(fakeCtx(), { statementHandle: "h1", requestId: UUID }, deps({ status })),
    ).rejects.toThrow(/still running/);
  });

  it("throws a terminal error for failed and canceled", async () => {
    const failed = vi.fn(async () =>
      statusResult("failed", { code: "002003", message: "does not exist" }),
    );
    await expect(
      awaitStatementImpl(fakeCtx(), { statementHandle: "h1", requestId: UUID }, deps({ status: failed })),
    ).rejects.toThrow(/failed \(002003\): does not exist/);

    const canceled = vi.fn(async () => statusResult("canceled"));
    await expect(
      awaitStatementImpl(fakeCtx(), { statementHandle: "h1", requestId: UUID }, deps({ status: canceled })),
    ).rejects.toThrow(/canceled/);
  });
});

describe("getStatementResultsImpl", () => {
  it("defaults the partition and byte limit", async () => {
    const results = vi.fn(async (input) => statementResult({ partition: input.partition ?? 0 }));
    await getStatementResultsImpl(
      fakeCtx(),
      { statementHandle: "h1", requestId: UUID },
      deps({ results }),
    );
    expect(results).toHaveBeenCalledWith({
      statementHandle: "h1",
      requestId: UUID,
      partition: 0,
      maxBytes: 3_500_000,
    });
  });

  it("passes an explicit partition through", async () => {
    const results = vi.fn(async (input) => statementResult({ partition: input.partition ?? 0 }));
    const result = await getStatementResultsImpl(
      fakeCtx(),
      { statementHandle: "h1", requestId: UUID, partition: 2, maxBytes: 100 },
      deps({ results }),
    );
    expect(results).toHaveBeenCalledWith({
      statementHandle: "h1",
      requestId: UUID,
      partition: 2,
      maxBytes: 100,
    });
    expect(result.partition).toBe(2);
  });
});

describe("cancelStatementImpl", () => {
  it("returns the statement and request ids", async () => {
    const cancel = vi.fn(async (input) => ({
      statementHandle: input.statementHandle,
      requestId: input.requestId,
      canceled: true as const,
    }));
    const result = await cancelStatementImpl(
      fakeCtx(),
      { statementHandle: "h1", requestId: UUID },
      deps({ cancel }),
    );
    expect(result).toEqual({ statementHandle: "h1", requestId: UUID, canceled: true });
  });
});
