import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import {
  getFailedInvoiceImpl,
  dunningStepImpl,
} from "@render-lab/tasks-stripe";
import { postMessageImpl } from "@render-lab/tasks-slack";

// Tier 2 live integration test (ADR-0010): opt-in, hits the real vendors.
// Runs ONLY when RUN_LIVE=1 and never gates `pnpm -r test`. It composes the
// same task impls the workflow does, using their real default deps, against a
// Stripe TEST-MODE invoice.
//
// Required env: STRIPE_API_KEY (test mode), DUNNING_INVOICE_ID (a test invoice),
// and optionally SLACK_WEBHOOK_URL (posts fall back to console if unset).
describe.skipIf(!process.env.RUN_LIVE)("dunning (live)", () => {
  it(
    "reads a real test invoice, runs a dunning turn, and alerts Slack",
    async () => {
      const invoiceId = process.env.DUNNING_INVOICE_ID;
      if (!invoiceId) {
        throw new Error("Set DUNNING_INVOICE_ID to a Stripe test-mode invoice.");
      }

      const invoice = await getFailedInvoiceImpl(fakeCtx(), { invoiceId });
      expect(invoice.id).toBe(invoiceId);

      const step = await dunningStepImpl(fakeCtx(), { invoiceId: invoice.id, maxAttempts: 4 });
      expect(["recovered", "retrying", "exhausted"]).toContain(step.outcome);

      const { delivered } = await postMessageImpl(fakeCtx(), {
        text: `Dunning ${step.outcome} for ${step.invoiceId} (live test)`,
        channel: process.env.SLACK_CHANNEL ?? "#billing",
      });
      // delivered is true with a webhook set, false when it falls back to console.
      expect(typeof delivered).toBe("boolean");
    },
    30_000,
  );
});
