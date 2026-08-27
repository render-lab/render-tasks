import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { upsertVectorsImpl } from "../src/upsertVectors.js";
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

describe("upsertVectorsImpl", () => {
  it("runs one upsert statement per row in a single batch", async () => {
    const batch = vi.fn(async (stmts: { sql: string; params?: unknown[] }[]) => ({
      rowCounts: stmts.map(() => 1),
    }));
    const res = await upsertVectorsImpl(
      fakeCtx(),
      {
        table: "docs",
        rows: [
          { id: "a", content: "hello", metadata: { k: 1 }, embedding: [1, 2] },
          { id: "b", embedding: [3, 4] },
        ],
      },
      fakeDeps({ batch }),
    );
    expect(batch).toHaveBeenCalledOnce();
    const stmts = batch.mock.calls[0]![0];
    expect(stmts).toHaveLength(2);
    expect(stmts[0]!.sql).toContain('INSERT INTO "docs"');
    expect(stmts[0]!.sql).toContain("ON CONFLICT (id) DO UPDATE");
    expect(stmts[0]!.params).toEqual(["a", "hello", { k: 1 }, "[1,2]"]);
    expect(stmts[1]!.params).toEqual(["b", null, null, "[3,4]"]);
    expect(res).toEqual({ table: "docs", upserted: 2 });
  });

  it("returns 0 without touching the DB for empty rows", async () => {
    const batch = vi.fn();
    const res = await upsertVectorsImpl(fakeCtx(), { table: "docs", rows: [] }, fakeDeps({ batch }));
    expect(res).toEqual({ table: "docs", upserted: 0 });
    expect(batch).not.toHaveBeenCalled();
  });

  it.each([[[]], [[NaN]], [[Infinity]]])(
    "rejects a malformed embedding %j before the batch opens",
    async (bad) => {
      const batch = vi.fn();
      await expect(
        upsertVectorsImpl(
          fakeCtx(),
          { table: "docs", rows: [{ id: "a", embedding: [1] }, { id: "b", embedding: bad as number[] }] },
          fakeDeps({ batch }),
        ),
      ).rejects.toThrow(/embedding/);
      expect(batch).not.toHaveBeenCalled();
    },
  );
});
