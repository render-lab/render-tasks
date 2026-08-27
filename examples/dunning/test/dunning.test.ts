import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { dunningStepImpl } from "@render-lab/tasks-stripe";
import { postMessageImpl } from "@render-lab/tasks-slack";

// Tier 1 composition test (ADR-0010/0011): the two task impls wired together
// with fakes injected at the vendor boundary. No network, no secrets — this
// runs by default in `pnpm -r test` and gates CI.

const inv = (o: Record<string, unknown> = {}) => ({
  id: "in_1",
  customerId: "cus_1",
  amountDue: 5000,
  currency: "usd",
  status: "open",
  attemptCount: 1,
  ...o,
});

describe("dunning composition", () => {
  it("alerts Slack when dunning is exhausted", async () => {
    const stripe = {
      getInvoice: vi.fn(async () => inv({ attemptCount: 4 })),
      payInvoice: vi.fn(async () => inv({ status: "open", attemptCount: 4 })),
      createRefund: vi.fn(),
    };
    const step = await dunningStepImpl(
      fakeCtx(),
      { invoiceId: "in_1", maxAttempts: 4 },
      { stripe } as any,
    );
    expect(step.outcome).toBe("exhausted");

    const post = vi.fn(async () => true);
    const { delivered } = await postMessageImpl(
      fakeCtx(),
      { text: `Dunning ${step.outcome} for ${step.invoiceId}` },
      { slack: { post } },
    );
    expect(delivered).toBe(true);
    expect(post.mock.calls[0]![0].text).toMatch(/exhausted/);
  });

  it("reports recovered when the retried payment succeeds", async () => {
    const stripe = {
      getInvoice: vi.fn(async () => inv({ attemptCount: 1 })),
      payInvoice: vi.fn(async () => inv({ status: "paid", attemptCount: 2 })),
      createRefund: vi.fn(),
    };
    const step = await dunningStepImpl(
      fakeCtx(),
      { invoiceId: "in_1", maxAttempts: 4 },
      { stripe } as any,
    );
    expect(step.outcome).toBe("recovered");

    const post = vi.fn(async () => true);
    await postMessageImpl(
      fakeCtx(),
      { text: `Dunning ${step.outcome} for ${step.invoiceId}` },
      { slack: { post } },
    );
    expect(post.mock.calls[0]![0].text).toMatch(/recovered/);
  });
});
