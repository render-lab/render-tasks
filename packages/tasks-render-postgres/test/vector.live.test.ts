import { fakeCtx } from "@render-lab/test-utils";
import { afterAll, describe, expect, it } from "vitest";
import { defaultDeps } from "../src/client.js";
import { executeImpl } from "../src/execute.js";
import { setupVectorStoreImpl } from "../src/setupVectorStore.js";
import { upsertVectorsImpl } from "../src/upsertVectors.js";
import { searchVectorsImpl } from "../src/searchVectors.js";
import { deleteVectorsImpl } from "../src/deleteVectors.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real DATABASE_URL (a Render
// Postgres instance with pgvector available) is set. Exercises the four
// vector tasks end to end against a scratch table it creates and drops.
describe.skipIf(!process.env.RUN_LIVE)("pgvector live round trip", () => {
  const table = `vector_live_test_${Date.now()}`;

  afterAll(async () => {
    await executeImpl(fakeCtx(), { sql: `DROP TABLE IF EXISTS "${table}"` }, defaultDeps);
  });

  it("sets up, upserts, searches (plain + filtered), and deletes (id + filter)", async () => {
    const setupRes = await setupVectorStoreImpl(
      fakeCtx(),
      { table, dimensions: 4, index: "hnsw" },
      defaultDeps,
    );
    expect(setupRes).toEqual({
      table,
      extensionReady: true,
      tableCreated: true,
      indexCreated: true,
    });

    // Re-running setup against the same table/index converges: nothing new created.
    const rerun = await setupVectorStoreImpl(fakeCtx(), { table, dimensions: 4, index: "hnsw" }, defaultDeps);
    expect(rerun.tableCreated).toBe(false);
    expect(rerun.indexCreated).toBe(false);

    const rows = [
      { id: "row-1", content: "first", metadata: { kind: "a" }, embedding: [1, 0, 0, 0] },
      { id: "row-2", content: "second", metadata: { kind: "b" }, embedding: [0, 1, 0, 0] },
      { id: "row-3", content: "third", metadata: { kind: "b" }, embedding: [0, 0, 1, 0] },
    ];
    const upsertRes = await upsertVectorsImpl(fakeCtx(), { table, rows }, defaultDeps);
    expect(upsertRes).toEqual({ table, upserted: 3 });

    // Query vector nearest row-1 (identical direction) — expect row-1 first,
    // with the highest similarity, in descending similarity order.
    const searchRes = await searchVectorsImpl(
      fakeCtx(),
      { table, embedding: [1, 0, 0, 0], limit: 10 },
      defaultDeps,
    );
    expect(searchRes.rows).toHaveLength(3);
    expect(searchRes.rows[0]!.id).toBe("row-1");
    expect(searchRes.rows[0]!.similarity).toBeCloseTo(1, 5);
    for (let i = 1; i < searchRes.rows.length; i++) {
      expect(searchRes.rows[i - 1]!.similarity).toBeGreaterThanOrEqual(searchRes.rows[i]!.similarity);
    }
    // The embedding column itself is never returned.
    expect(searchRes.rows[0]).not.toHaveProperty("embedding");

    // Filtered search: only rows whose metadata contains { kind: "b" }.
    const filteredRes = await searchVectorsImpl(
      fakeCtx(),
      { table, embedding: [1, 0, 0, 0], filter: { kind: "b" } },
      defaultDeps,
    );
    expect(filteredRes.rows).toHaveLength(2);
    expect(filteredRes.rows.map((r) => r.id).sort()).toEqual(["row-2", "row-3"]);

    // Delete by id.
    const deleteByIdRes = await deleteVectorsImpl(fakeCtx(), { table, ids: ["row-1"] }, defaultDeps);
    expect(deleteByIdRes).toEqual({ table, deleted: 1 });

    // Delete by filter — both remaining rows match { kind: "b" }.
    const deleteByFilterRes = await deleteVectorsImpl(
      fakeCtx(),
      { table, filter: { kind: "b" } },
      defaultDeps,
    );
    expect(deleteByFilterRes.deleted).toBeGreaterThanOrEqual(1);

    const remaining = await searchVectorsImpl(fakeCtx(), { table, embedding: [1, 0, 0, 0] }, defaultDeps);
    expect(remaining.rows).toHaveLength(0);
  });
});
