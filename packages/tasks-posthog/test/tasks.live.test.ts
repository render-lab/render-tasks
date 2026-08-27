import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { captureImpl } from "../src/capture.js";
import { evaluateFlagsImpl } from "../src/evaluateFlags.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 and real PostHog credentials
// (POSTHOG_PROJECT_API_KEY, POSTHOG_PERSONAL_API_KEY, POSTHOG_PROJECT_ID) are
// set. It never runs on `pnpm -r test`.
describe.skipIf(!process.env.RUN_LIVE)("posthog live", () => {
  it("captures an event through the default port", async () => {
    const result = await captureImpl(fakeCtx(), {
      event: "render_tasks_live_test",
      distinctId: `live-${Date.now()}`,
      properties: { source: "tasks-posthog live test" },
    });
    expect(result).toEqual({ accepted: true, eventCount: 1 });
  });

  it("evaluates feature flags for a distinct id", async () => {
    const result = await evaluateFlagsImpl(fakeCtx(), {
      distinctId: `live-${Date.now()}`,
    });
    expect(Array.isArray(result.flags)).toBe(true);
  });
});
