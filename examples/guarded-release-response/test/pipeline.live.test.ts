import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { getMonitorImpl } from "@render-lab/tasks-datadog";
import { listEventsImpl } from "@render-lab/tasks-workos";

// Tier 2 (opt-in): real, READ-ONLY vendor reads. Guarded by RUN_LIVE=1 so it
// never runs on `pnpm -r test`. It creates no incidents, approvals, exports, or
// annotations — it only confirms the configured Datadog monitor and a WorkOS
// event page are reachable with real credentials.
describe.skipIf(!process.env.RUN_LIVE)("guarded release live reads", () => {
  it("reads the configured Datadog monitor and WorkOS event page", async () => {
    const monitorId = Number(process.env.DATADOG_MONITOR_ID);
    if (!Number.isInteger(monitorId)) {
      throw new Error("DATADOG_MONITOR_ID is required when RUN_LIVE=1");
    }
    await expect(getMonitorImpl(fakeCtx(), { monitorId })).resolves.toHaveProperty(
      "id",
      monitorId,
    );
    await expect(
      listEventsImpl(fakeCtx(), {
        events: (process.env.WORKOS_EVENT_TYPES ?? "").split(",").filter(Boolean),
        limit: 1,
      }),
    ).resolves.toHaveProperty("data");
  });
});
