import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { deleteVectorsImpl } from "../src/deleteVectors.js";
import type { PostgresDeps, PostgresPort } from "../src/client.js";

function fakeDeps(port: Partial<PostgresPort>): PostgresDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    db: {
      query: port.query ?? (notCalled("query") as any),
      batch: port.batch ?? (notCalled("batch") as any),
    },
  };
}

describe("deleteVectorsImpl", () => {
  it("deletes by ids", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 2 }));
    const res = await deleteVectorsImpl(
      fakeCtx(),
      { table: "docs", ids: ["a", "b"] },
      fakeDeps({ query }),
    );
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('DELETE FROM "docs" WHERE id = ANY($1)');
    expect(params).toEqual([["a", "b"]]);
    expect(res).toEqual({ table: "docs", deleted: 2 });
  });

  it("deletes by filter", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 7 }));
    const res = await deleteVectorsImpl(
      fakeCtx(),
      { table: "docs", filter: { source: "old" } },
      fakeDeps({ query }),
    );
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('DELETE FROM "docs" WHERE metadata @> $1::jsonb');
    expect(params).toEqual(['{"source":"old"}']);
    expect(res.deleted).toBe(7);
  });

  it.each([
    [{ table: "t" }],
    [{ table: "t", ids: ["a"], filter: { k: 1 } }],
    [{ table: "t", ids: [] }],
    [{ table: "t", filter: {} }],
    [{ table: "t", filter: { source: undefined } }],
  ])("throws on invalid selector %j without querying", async (input) => {
    const query = vi.fn();
    await expect(
      deleteVectorsImpl(fakeCtx(), input as never, fakeDeps({ query })),
    ).rejects.toThrow(/exactly one|non-empty|defined value/i);
    expect(query).not.toHaveBeenCalled();
  });
});
