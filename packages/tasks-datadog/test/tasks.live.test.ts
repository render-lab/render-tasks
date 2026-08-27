import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { searchMonitorsImpl } from "../src/searchMonitors.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and real DD_API_KEY / DD_APP_KEY
// (and optionally DD_SITE) are set.
describe.skipIf(!process.env.RUN_LIVE)("datadog live", () => {
  it("searches monitors through the default port", async () => {
    const monitors = await searchMonitorsImpl(fakeCtx(), { perPage: 5 });
    expect(Array.isArray(monitors)).toBe(true);
    for (const monitor of monitors) {
      expect(typeof monitor.id).toBe("number");
      expect(typeof monitor.overallState).toBe("string");
    }
  });
});
