import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getFailedInvoiceImpl } from "../src/getFailedInvoice.js";
import { retryChargeImpl } from "../src/retryCharge.js";
import { refundImpl } from "../src/refund.js";
import type { StripePort } from "../src/client.js";
import type { InvoiceDTO, RefundResult } from "../src/types.js";

const invoice: InvoiceDTO = {
  id: "in_1",
  customerId: "cus_1",
  amountDue: 5000,
  currency: "usd",
  status: "open",
  attemptCount: 2,
  hostedInvoiceUrl: "https://pay.stripe.com/in_1",
};

describe("getFailedInvoiceImpl", () => {
  it("delegates to the port and returns the invoice DTO", async () => {
    const getInvoice = vi.fn(async () => invoice);
    const stripe: StripePort = {
      getInvoice,
      payInvoice: vi.fn(),
      createRefund: vi.fn(),
    };

    const res = await getFailedInvoiceImpl(fakeCtx(), { invoiceId: "in_1" }, { stripe });

    expect(getInvoice).toHaveBeenCalledWith("in_1");
    expect(res).toEqual(invoice);
  });
});

describe("retryChargeImpl", () => {
  it("attempts payment and reports 'paid' true when the status is paid", async () => {
    const payInvoice = vi.fn(async () => ({
      ...invoice,
      status: "paid",
      attemptCount: 3,
    }));
    const stripe: StripePort = {
      getInvoice: vi.fn(),
      payInvoice,
      createRefund: vi.fn(),
    };

    const res = await retryChargeImpl(fakeCtx(), { invoiceId: "in_1" }, { stripe });

    expect(payInvoice).toHaveBeenCalledWith("in_1");
    expect(res).toEqual({
      invoiceId: "in_1",
      status: "paid",
      paid: true,
      attemptCount: 3,
    });
  });

  it("reports 'paid' false when the invoice is still open", async () => {
    const stripe: StripePort = {
      getInvoice: vi.fn(),
      payInvoice: vi.fn(async () => invoice),
      createRefund: vi.fn(),
    };

    const res = await retryChargeImpl(fakeCtx(), { invoiceId: "in_1" }, { stripe });

    expect(res.paid).toBe(false);
    expect(res.status).toBe("open");
  });
});

describe("refundImpl", () => {
  it("delegates to the port and returns the refund DTO", async () => {
    const result: RefundResult = {
      refundId: "re_1",
      status: "succeeded",
      amount: 5000,
      currency: "usd",
    };
    const createRefund = vi.fn(async () => result);
    const stripe: StripePort = {
      getInvoice: vi.fn(),
      payInvoice: vi.fn(),
      createRefund,
    };

    const res = await refundImpl(
      fakeCtx(),
      { chargeId: "ch_1", reason: "requested_by_customer" },
      { stripe },
    );

    expect(createRefund).toHaveBeenCalledWith({
      chargeId: "ch_1",
      reason: "requested_by_customer",
    });
    expect(res).toEqual(result);
  });
});
