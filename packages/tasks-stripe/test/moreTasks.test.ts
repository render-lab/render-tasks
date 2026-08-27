import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { verifyWebhookImpl } from "../src/verifyWebhook.js";
import { getCustomerImpl } from "../src/getCustomer.js";
import { createCustomerImpl } from "../src/createCustomer.js";
import { listSubscriptionsImpl } from "../src/listSubscriptions.js";
import { cancelSubscriptionImpl } from "../src/cancelSubscription.js";
import { createInvoiceImpl } from "../src/createInvoice.js";
import { createPaymentIntentImpl } from "../src/createPaymentIntent.js";
import { createCheckoutSessionImpl } from "../src/createCheckoutSession.js";
import type { StripePort } from "../src/client.js";
import type {
  CheckoutSessionDTO,
  CustomerDTO,
  InvoiceDTO,
  PaymentIntentDTO,
  SubscriptionDTO,
  WebhookEventDTO,
} from "../src/types.js";

/** A StripePort whose every method rejects — override just the ones a test uses. */
const basePort = (): StripePort => ({
  getInvoice: vi.fn(),
  payInvoice: vi.fn(),
  createRefund: vi.fn(),
  verifyWebhook: vi.fn(),
  getCustomer: vi.fn(),
  createCustomer: vi.fn(),
  listSubscriptions: vi.fn(),
  cancelSubscription: vi.fn(),
  createInvoice: vi.fn(),
  createPaymentIntent: vi.fn(),
  createCheckoutSession: vi.fn(),
});

const customer: CustomerDTO = {
  id: "cus_1",
  email: "a@b.com",
  name: "Ada",
  metadata: { tier: "pro" },
};

describe("verifyWebhookImpl", () => {
  it("delegates payload, signature, and secret to the port and returns the event", async () => {
    const event: WebhookEventDTO = {
      id: "evt_1",
      type: "invoice.payment_failed",
      verified: true,
      data: { id: "in_1" },
    };
    const verifyWebhook = vi.fn(async () => event);
    const stripe: StripePort = { ...basePort(), verifyWebhook };

    const res = await verifyWebhookImpl(
      fakeCtx(),
      { payload: "{...}", signature: "sig", secret: "whsec_x" },
      { stripe },
    );

    expect(verifyWebhook).toHaveBeenCalledWith("{...}", "sig", "whsec_x");
    expect(res).toEqual(event);
  });

  it("propagates the error the port throws on a bad signature", async () => {
    const stripe: StripePort = {
      ...basePort(),
      verifyWebhook: vi.fn(async () => {
        throw new Error("Stripe webhook signature verification failed: bad sig");
      }),
    };

    await expect(
      verifyWebhookImpl(fakeCtx(), { payload: "{}", signature: "nope" }, { stripe }),
    ).rejects.toThrow(/signature verification failed/);
  });
});

describe("getCustomerImpl", () => {
  it("delegates to the port and returns the customer DTO", async () => {
    const getCustomer = vi.fn(async () => customer);
    const stripe: StripePort = { ...basePort(), getCustomer };

    const res = await getCustomerImpl(fakeCtx(), { customerId: "cus_1" }, { stripe });

    expect(getCustomer).toHaveBeenCalledWith("cus_1");
    expect(res).toEqual(customer);
  });
});

describe("createCustomerImpl", () => {
  it("delegates the create input to the port and returns the DTO", async () => {
    const createCustomer = vi.fn(async () => customer);
    const stripe: StripePort = { ...basePort(), createCustomer };
    const input = { email: "a@b.com", name: "Ada", metadata: { tier: "pro" } };

    const res = await createCustomerImpl(fakeCtx(), input, { stripe });

    expect(createCustomer).toHaveBeenCalledWith(input);
    expect(res).toEqual(customer);
  });
});

describe("listSubscriptionsImpl", () => {
  it("delegates the filter to the port and returns subscription DTOs", async () => {
    const subs: SubscriptionDTO[] = [
      {
        id: "sub_1",
        status: "active",
        customerId: "cus_1",
        currentPeriodEnd: 1_700_000_000,
        items: [{ priceId: "price_1", quantity: 2 }],
      },
    ];
    const listSubscriptions = vi.fn(async () => subs);
    const stripe: StripePort = { ...basePort(), listSubscriptions };
    const input = { customerId: "cus_1", status: "active" };

    const res = await listSubscriptionsImpl(fakeCtx(), input, { stripe });

    expect(listSubscriptions).toHaveBeenCalledWith(input);
    expect(res).toEqual(subs);
  });
});

describe("cancelSubscriptionImpl", () => {
  it("delegates to the port and returns the updated subscription DTO", async () => {
    const sub: SubscriptionDTO = {
      id: "sub_1",
      status: "canceled",
      customerId: "cus_1",
      currentPeriodEnd: 1_700_000_000,
      items: [],
    };
    const cancelSubscription = vi.fn(async () => sub);
    const stripe: StripePort = { ...basePort(), cancelSubscription };
    const input = { subscriptionId: "sub_1", atPeriodEnd: true };

    const res = await cancelSubscriptionImpl(fakeCtx(), input, { stripe });

    expect(cancelSubscription).toHaveBeenCalledWith(input);
    expect(res).toEqual(sub);
  });
});

describe("createInvoiceImpl", () => {
  it("delegates to the port and returns the invoice DTO", async () => {
    const invoice: InvoiceDTO = {
      id: "in_9",
      customerId: "cus_1",
      amountDue: 0,
      currency: "usd",
      status: "draft",
      attemptCount: 0,
    };
    const createInvoice = vi.fn(async () => invoice);
    const stripe: StripePort = { ...basePort(), createInvoice };
    const input = { customerId: "cus_1", autoAdvance: true };

    const res = await createInvoiceImpl(fakeCtx(), input, { stripe });

    expect(createInvoice).toHaveBeenCalledWith(input);
    expect(res).toEqual(invoice);
  });
});

describe("createPaymentIntentImpl", () => {
  it("delegates to the port and returns the payment intent DTO", async () => {
    const intent: PaymentIntentDTO = {
      id: "pi_1",
      clientSecret: "pi_1_secret",
      status: "requires_payment_method",
      amount: 2500,
      currency: "usd",
    };
    const createPaymentIntent = vi.fn(async () => intent);
    const stripe: StripePort = { ...basePort(), createPaymentIntent };
    const input = { amount: 2500, currency: "usd", customerId: "cus_1" };

    const res = await createPaymentIntentImpl(fakeCtx(), input, { stripe });

    expect(createPaymentIntent).toHaveBeenCalledWith(input);
    expect(res).toEqual(intent);
  });
});

describe("createCheckoutSessionImpl", () => {
  it("delegates to the port and returns the session DTO", async () => {
    const session: CheckoutSessionDTO = {
      id: "cs_1",
      url: "https://checkout.stripe.com/c/cs_1",
    };
    const createCheckoutSession = vi.fn(async () => session);
    const stripe: StripePort = { ...basePort(), createCheckoutSession };
    const input = {
      lineItems: [{ priceId: "price_1", quantity: 1 }],
      successUrl: "https://ok",
      cancelUrl: "https://no",
    };

    const res = await createCheckoutSessionImpl(fakeCtx(), input, { stripe });

    expect(createCheckoutSession).toHaveBeenCalledWith(input);
    expect(res).toEqual(session);
  });
});
