import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { listEventsImpl } from "../src/listEvents.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real WORKOS_API_KEY are set.
describe.skipIf(!process.env.RUN_LIVE)("workos live", () => {
  it("reads one ordered page of events through the default port", async () => {
    const result = await listEventsImpl(fakeCtx(), { order: "desc", limit: 5 });
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.listMetadata).toHaveProperty("after");
  });
});
