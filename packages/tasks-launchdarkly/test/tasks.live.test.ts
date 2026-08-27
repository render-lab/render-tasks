import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { getFlagImpl } from "../src/getFlag.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and a real LAUNCHDARKLY_ACCESS_TOKEN
// (plus LD_LIVE_PROJECT_KEY / LD_LIVE_FLAG_KEY) are set.
describe.skipIf(!process.env.RUN_LIVE)("launchdarkly live", () => {
  it("reads a flag through the default port", async () => {
    const projectKey = process.env.LD_LIVE_PROJECT_KEY ?? "default";
    const flagKey = process.env.LD_LIVE_FLAG_KEY;
    if (!flagKey) {
      throw new Error("LD_LIVE_FLAG_KEY is required for the live flag read test.");
    }
    const flag = await getFlagImpl(fakeCtx(), { projectKey, flagKey });
    expect(flag.key).toBe(flagKey);
    expect(Array.isArray(flag.variations)).toBe(true);
  });
});
