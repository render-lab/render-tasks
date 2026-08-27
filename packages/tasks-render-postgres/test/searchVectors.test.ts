import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { searchVectorsImpl } from "../src/searchVectors.js";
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

const hit = { id: "a", content: "c", metadata: { k: 1 }, similarity: 0.93 };

describe("searchVectorsImpl", () => {
  it("assembles params with defaults (no filter, no maxDistance, limit 10)", async () => {
    const query = vi.fn(async () => ({ rows: [hit], rowCount: 1 }));
    const res = await searchVectorsImpl(
      fakeCtx(),
      { table: "docs", embedding: [1, 2] },
      fakeDeps({ query }),
    );
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('FROM "docs"');
    expect(sql).toContain("embedding <=> $1::vector");
    expect(params).toEqual(["[1,2]", null, null, 10]);
    expect(res.rows).toEqual([hit]);
  });

  it("passes filter and maxDistance and caps limit at 1000", async () => {
    const query = vi.fn(async () => ({ rows: [], rowCount: 0 }));
    await searchVectorsImpl(
      fakeCtx(),
      { table: "docs", embedding: [1], filter: { lang: "fr" }, maxDistance: 0.3, limit: 5000 },
      fakeDeps({ query }),
    );
    const [, params] = query.mock.calls[0]!;
    expect(params).toEqual(["[1]", '{"lang":"fr"}', 0.3, 1000]);
  });

  it("rejects a malformed embedding before querying", async () => {
    const query = vi.fn();
    await expect(
      searchVectorsImpl(fakeCtx(), { table: "docs", embedding: [] }, fakeDeps({ query })),
    ).rejects.toThrow(/embedding/);
    expect(query).not.toHaveBeenCalled();
  });

  it.each([[{}], [{ lang: undefined }]])(
    "rejects an empty/all-undefined filter %j without querying",
    async (filter) => {
      const query = vi.fn();
      await expect(
        searchVectorsImpl(fakeCtx(), { table: "docs", embedding: [1], filter }, fakeDeps({ query })),
      ).rejects.toThrow(/filter/);
      expect(query).not.toHaveBeenCalled();
    },
  );
});
