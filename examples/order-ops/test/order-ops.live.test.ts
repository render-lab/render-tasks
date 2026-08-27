import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { runOrderOps } from "../src/pipeline.js";

// Tier 2 (ADR-0010): hits real Shopify / Resend / Slack. Skipped unless
// RUN_LIVE is set, and only meaningful with real credentials in the env:
//   SHOPIFY_STORE, SHOPIFY_ACCESS_TOKEN, SHOPIFY_LOCATION_ID, ORDER_FROM_EMAIL,
//   ORDER_ID, and (optional) RESEND_API_KEY / SLACK_WEBHOOK_URL.
// Run with: pnpm -C examples/order-ops test:live  (with RUN_LIVE=1 set).
describe.skipIf(!process.env.RUN_LIVE)("order-ops (live)", () => {
  it("fulfills a real order end to end via the default steps", async () => {
    const cfg = loadConfig();
    const result = await runOrderOps(fakeCtx(), cfg);

    expect(result.orderId).toBe(cfg.orderId);
    expect(result.fulfilled).toBe(true);
    expect(result.itemsAdjusted).toBeGreaterThanOrEqual(0);
  });
});
