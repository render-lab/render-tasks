import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { ensureDatasetImpl } from "../src/ensureDataset.js";
import { upsertDatasetRowsImpl } from "../src/upsertDatasetRows.js";
import { listDatasetRowsImpl } from "../src/listDatasetRows.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real BRAINTRUST_API_KEY (plus a
// BRAINTRUST_PROJECT_ID) are set. It never gates `pnpm -r test`.
describe.skipIf(!process.env.RUN_LIVE)("braintrust live", () => {
  const projectId = process.env.BRAINTRUST_PROJECT_ID ?? "";

  it("find-or-creates a dataset, upserts a row, and reads it back", async () => {
    const name = `render-tasks-live-${Date.now()}`;
    const dataset = await ensureDatasetImpl(fakeCtx(), { projectId, name });
    expect(dataset.id).not.toBe("");

    const { rowIds } = await upsertDatasetRowsImpl(fakeCtx(), {
      datasetId: dataset.id,
      rows: [{ id: "row-1", input: { q: "hello" }, expected: "world" }],
    });
    expect(rowIds).toContain("row-1");

    const { rows } = await listDatasetRowsImpl(fakeCtx(), {
      datasetId: dataset.id,
      limit: 10,
    });
    expect(rows.some((r) => r.id === "row-1")).toBe(true);
  });
});
