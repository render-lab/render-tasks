import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { setupVectorStoreImpl } from "../src/setupVectorStore.js";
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

/** Fake that answers to_regclass probes (null = absent) and records DDL. */
function ddlFake(existing: { table?: boolean; index?: boolean }) {
  const sqls: string[] = [];
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    sqls.push(sql);
    if (sql.includes("to_regclass")) {
      const probe = String(params?.[0] ?? "");
      const isIndex = probe.includes("_embedding_idx");
      const present = isIndex ? existing.index : existing.table;
      return { rows: [{ r: present ? probe : null }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
  return { query, sqls };
}

describe("setupVectorStoreImpl", () => {
  it("creates extension, table, and hnsw index by default", async () => {
    const { query, sqls } = ddlFake({});
    const res = await setupVectorStoreImpl(
      fakeCtx(),
      { table: "docs", dimensions: 4 },
      fakeDeps({ query }),
    );
    expect(sqls.some((s) => s.includes("CREATE EXTENSION IF NOT EXISTS vector"))).toBe(true);
    expect(sqls.some((s) => s.includes('CREATE TABLE IF NOT EXISTS "docs"') && s.includes("vector(4) NOT NULL"))).toBe(true);
    expect(sqls.some((s) => s.includes('CREATE INDEX IF NOT EXISTS "docs_embedding_idx"') && s.includes("USING hnsw (embedding vector_cosine_ops)"))).toBe(true);
    expect(res).toEqual({ table: "docs", extensionReady: true, tableCreated: true, indexCreated: true });
  });

  it("uses ivfflat when asked and skips the index for none", async () => {
    const a = ddlFake({});
    await setupVectorStoreImpl(fakeCtx(), { table: "t", dimensions: 3, index: "ivfflat" }, fakeDeps({ query: a.query }));
    expect(a.sqls.some((s) => s.includes("USING ivfflat (embedding vector_cosine_ops)"))).toBe(true);

    const b = ddlFake({});
    const res = await setupVectorStoreImpl(fakeCtx(), { table: "t", dimensions: 3, index: "none" }, fakeDeps({ query: b.query }));
    expect(b.sqls.some((s) => s.includes("CREATE INDEX"))).toBe(false);
    expect(res.indexCreated).toBe(false);
  });

  it("reports found-not-created flags", async () => {
    const { query } = ddlFake({ table: true, index: true });
    const res = await setupVectorStoreImpl(fakeCtx(), { table: "t", dimensions: 3 }, fakeDeps({ query }));
    expect(res.tableCreated).toBe(false);
    expect(res.indexCreated).toBe(false);
  });

  it.each([0, -1, 1.5, 20000, NaN])("rejects dimensions %p before any query", async (d) => {
    const query = vi.fn();
    await expect(
      setupVectorStoreImpl(fakeCtx(), { table: "t", dimensions: d as number }, fakeDeps({ query })),
    ).rejects.toThrow(/dimensions/);
    expect(query).not.toHaveBeenCalled();
  });

  it("truncates the index name to the 63-char cap, keeping the suffix", async () => {
    const table = "x".repeat(60);
    const { sqls, query } = ddlFake({});
    await setupVectorStoreImpl(fakeCtx(), { table, dimensions: 3 }, fakeDeps({ query }));
    const idx = sqls.find((s) => s.includes("CREATE INDEX"))!;
    const m = idx.match(/CREATE INDEX IF NOT EXISTS "([^"]+)"/)!;
    expect(m[1]!.length).toBeLessThanOrEqual(63);
    expect(m[1]!.endsWith("_embedding_idx")).toBe(true);
  });

  it("rejects invalid index values before any query", async () => {
    const query = vi.fn();
    await expect(
      setupVectorStoreImpl(
        fakeCtx(),
        { table: "t", dimensions: 3, index: 'foo"; DROP TABLE x;--' as never },
        fakeDeps({ query }),
      ),
    ).rejects.toThrow(/index/);
    expect(query).not.toHaveBeenCalled();
  });
});
