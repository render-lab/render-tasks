import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { searchImpl } from "../src/search.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real EXA_API_KEY are set.
describe.skipIf(!process.env.RUN_LIVE)("exa live", () => {
  it("searches through the default port with a bounded result", async () => {
    const result = await searchImpl(fakeCtx(), {
      query: "Render Workflows",
      numResults: 1,
      maxContentChars: 20_000,
    });
    expect(result.requestId.length).toBeGreaterThan(0);
    expect(result.results).toHaveLength(1);
    expect(result.results[0].url.length).toBeGreaterThan(0);
  });
});
