import Stripe from "stripe";
import type {
  CancelSubscriptionInput,
  CheckoutSessionDTO,
  CreateCheckoutSessionInput,
  CreateCustomerInput,
  CreateInvoiceInput,
  CreatePaymentIntentInput,
  CustomerDTO,
  InvoiceDTO,
  ListSubscriptionsInput,
  PaymentIntentDTO,
  RefundInput,
  RefundResult,
  SubscriptionDTO,
  WebhookEventDTO,
} from "./types.js";

/**
 * The slice of Stripe the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps the Stripe SDK.
 */
export interface StripePort {
  getInvoice(id: string): Promise<InvoiceDTO>;
  payInvoice(id: string): Promise<InvoiceDTO>;
  createRefund(input: RefundInput): Promise<RefundResult>;
  /**
   * Verify a webhook signature and return the event. Signature crypto, not a
   * network call. `secret` defaults to `STRIPE_WEBHOOK_SECRET` when omitted.
   * Throws on a bad signature.
   */
  verifyWebhook(
    payload: string,
    signature: string,
    secret?: string,
  ): Promise<WebhookEventDTO>;
  getCustomer(id: string): Promise<CustomerDTO>;
  createCustomer(input: CreateCustomerInput): Promise<CustomerDTO>;
  listSubscriptions(input: ListSubscriptionsInput): Promise<SubscriptionDTO[]>;
  cancelSubscription(input: CancelSubscriptionInput): Promise<SubscriptionDTO>;
  createInvoice(input: CreateInvoiceInput): Promise<InvoiceDTO>;
  createPaymentIntent(
    input: CreatePaymentIntentInput,
  ): Promise<PaymentIntentDTO>;
  createCheckoutSession(
    input: CreateCheckoutSessionInput,
  ): Promise<CheckoutSessionDTO>;
}

export interface StripeDeps {
  stripe: StripePort;
}

/** A Stripe invoice can carry the customer as an id, an expanded object, or null. */
type RawCustomer = string | { id: string } | null | undefined;

function customerId(customer: RawCustomer): string {
  if (typeof customer === "string") return customer;
  return customer?.id ?? "";
}

/** Flatten a Stripe invoice into our JSON-serializable DTO. */
export function toInvoiceDTO(raw: Stripe.Invoice): InvoiceDTO {
  return {
    id: raw.id ?? "",
    customerId: customerId(raw.customer as RawCustomer),
    amountDue: raw.amount_due,
    currency: raw.currency,
    status: raw.status ?? "",
    attemptCount: raw.attempt_count,
    ...(raw.hosted_invoice_url
      ? { hostedInvoiceUrl: raw.hosted_invoice_url }
      : {}),
  };
}

/** Flatten a Stripe refund into our JSON-serializable DTO. */
export function toRefundResult(raw: Stripe.Refund): RefundResult {
  return {
    refundId: raw.id,
    status: raw.status ?? "",
    amount: raw.amount,
    currency: raw.currency,
  };
}

/** Flatten a verified Stripe event into our JSON-serializable DTO. */
export function toWebhookEventDTO(raw: Stripe.Event): WebhookEventDTO {
  return {
    id: raw.id,
    type: raw.type,
    verified: true,
    data: (raw.data.object ?? {}) as unknown as Record<string, unknown>,
  };
}

/**
 * Flatten a Stripe customer into our JSON-serializable DTO. A deleted customer
 * carries only an id; its email/name/metadata come back empty.
 */
export function toCustomerDTO(
  raw: Stripe.Customer | Stripe.DeletedCustomer,
): CustomerDTO {
  const full = raw as Stripe.Customer;
  return {
    id: raw.id,
    email: full.email ?? "",
    name: full.name ?? "",
    metadata: full.metadata ?? {},
  };
}

/** Flatten a Stripe subscription into our JSON-serializable DTO. */
export function toSubscriptionDTO(raw: Stripe.Subscription): SubscriptionDTO {
  return {
    id: raw.id,
    status: raw.status,
    customerId: customerId(raw.customer as RawCustomer),
    currentPeriodEnd: raw.current_period_end,
    items: raw.items.data.map((item) => ({
      priceId: item.price?.id ?? "",
      quantity: item.quantity ?? 1,
    })),
  };
}

/** Flatten a Stripe payment intent into our JSON-serializable DTO. */
export function toPaymentIntentDTO(
  raw: Stripe.PaymentIntent,
): PaymentIntentDTO {
  return {
    id: raw.id,
    clientSecret: raw.client_secret ?? "",
    status: raw.status,
    amount: raw.amount,
    currency: raw.currency,
  };
}

/** Flatten a Stripe Checkout session into our JSON-serializable DTO. */
export function toCheckoutSessionDTO(
  raw: Stripe.Checkout.Session,
): CheckoutSessionDTO {
  return {
    id: raw.id,
    url: raw.url ?? "",
  };
}

/**
 * Default Stripe port backed by the Stripe SDK. The client is constructed
 * lazily on first use, so importing the package never requires a
 * STRIPE_API_KEY. Vendor network retries are disabled (`maxNetworkRetries: 0`)
 * so the durable task retry is the single source of truth (ADR-0005).
 */
export function stripeSdkPort(): StripePort {
  let client: Stripe | undefined;
  const get = () =>
    (client ??= new Stripe(process.env.STRIPE_API_KEY ?? "", {
      maxNetworkRetries: 0,
    }));

  return {
    async getInvoice(id) {
      return toInvoiceDTO(await get().invoices.retrieve(id));
    },
    async payInvoice(id) {
      return toInvoiceDTO(await get().invoices.pay(id));
    },
    async createRefund(input) {
      const refund = await get().refunds.create({
        ...(input.chargeId ? { charge: input.chargeId } : {}),
        ...(input.paymentIntentId
          ? { payment_intent: input.paymentIntentId }
          : {}),
        ...(input.amount != null ? { amount: input.amount } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
      });
      return toRefundResult(refund);
    },
    async verifyWebhook(payload, signature, secret) {
      const whsec = secret ?? process.env.STRIPE_WEBHOOK_SECRET ?? "";
      try {
        // constructEvent verifies the HMAC signature and throws on mismatch.
        const event = get().webhooks.constructEvent(payload, signature, whsec);
        return toWebhookEventDTO(event);
      } catch (err) {
        throw new Error(
          `Stripe webhook signature verification failed: ${
            (err as Error).message
          }`,
        );
      }
    },
    async getCustomer(id) {
      return toCustomerDTO(await get().customers.retrieve(id));
    },
    async createCustomer(input) {
      const customer = await get().customers.create({
        email: input.email,
        ...(input.name ? { name: input.name } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      });
      return toCustomerDTO(customer);
    },
    async listSubscriptions(input) {
      const res = await get().subscriptions.list({
        customer: input.customerId,
        ...(input.status
          ? { status: input.status as Stripe.SubscriptionListParams.Status }
          : {}),
      });
      return res.data.map(toSubscriptionDTO);
    },
    async cancelSubscription(input) {
      const subscription = input.atPeriodEnd
        ? await get().subscriptions.update(input.subscriptionId, {
            cancel_at_period_end: true,
          })
        : await get().subscriptions.cancel(input.subscriptionId);
      return toSubscriptionDTO(subscription);
    },
    async createInvoice(input) {
      const invoice = await get().invoices.create({
        customer: input.customerId,
        ...(input.autoAdvance != null
          ? { auto_advance: input.autoAdvance }
          : {}),
      });
      return toInvoiceDTO(invoice);
    },
    async createPaymentIntent(input) {
      const intent = await get().paymentIntents.create({
        amount: input.amount,
        currency: input.currency,
        ...(input.customerId ? { customer: input.customerId } : {}),
        ...(input.metadata ? { metadata: input.metadata } : {}),
      });
      return toPaymentIntentDTO(intent);
    },
    async createCheckoutSession(input) {
      const session = await get().checkout.sessions.create({
        line_items: input.lineItems.map((item) => ({
          price: item.priceId,
          quantity: item.quantity,
        })),
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        mode: input.mode ?? "payment",
      });
      return toCheckoutSessionDTO(session);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: StripeDeps = { stripe: stripeSdkPort() };
