import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { dunningStepImpl } from "../src/dunningStep.js";

const inv = (o: Partial<any> = {}) => ({
  id: "in_1",
  customerId: "cus_1",
  amountDue: 5000,
  currency: "usd",
  status: "open",
  attemptCount: 1,
  ...o,
});

describe("dunningStepImpl", () => {
  it("returns 'recovered' when the retried payment succeeds", async () => {
    const port = {
      getInvoice: vi.fn(async () => inv()),
      payInvoice: vi.fn(async () => inv({ status: "paid", attemptCount: 2 })),
      createRefund: vi.fn(),
    };
    const res = await dunningStepImpl(
      fakeCtx(),
      { invoiceId: "in_1" },
      { stripe: port } as any,
    );
    expect(res.outcome).toBe("recovered");
    expect(res.attemptCount).toBe(2);
  });

  it("returns 'exhausted' when attemptCount has reached maxAttempts and still unpaid", async () => {
    const port = {
      getInvoice: vi.fn(async () => inv({ attemptCount: 4 })),
      payInvoice: vi.fn(async () => inv({ status: "open", attemptCount: 4 })),
      createRefund: vi.fn(),
    };
    const res = await dunningStepImpl(
      fakeCtx(),
      { invoiceId: "in_1", maxAttempts: 4 },
      { stripe: port } as any,
    );
    expect(res.outcome).toBe("exhausted");
  });

  it("returns 'retrying' when unpaid but attempts remain", async () => {
    const port = {
      getInvoice: vi.fn(async () => inv({ attemptCount: 1 })),
      payInvoice: vi.fn(async () => inv({ status: "open", attemptCount: 2 })),
      createRefund: vi.fn(),
    };
    const res = await dunningStepImpl(
      fakeCtx(),
      { invoiceId: "in_1", maxAttempts: 4 },
      { stripe: port } as any,
    );
    expect(res.outcome).toBe("retrying");
  });
});
