import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { ensureDatasetImpl } from "../src/ensureDataset.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real LANGSMITH_API_KEY are set.
// It never gates `pnpm -r test`.
describe.skipIf(!process.env.RUN_LIVE)("langsmith live", () => {
  it("find-or-creates a dataset through the default hybrid port", async () => {
    const name = `render-tasks-live-${Date.now()}`;
    const dataset = await ensureDatasetImpl(fakeCtx(), {
      name,
      description: "render-tasks live smoke test",
    });
    expect(dataset.name).toBe(name);
    expect(dataset.id).toBeTruthy();

    // Find-or-create must converge: a second call returns the same dataset.
    const again = await ensureDatasetImpl(fakeCtx(), { name });
    expect(again.id).toBe(dataset.id);
  });
});
