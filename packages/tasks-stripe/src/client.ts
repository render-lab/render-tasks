import Stripe from "stripe";
import type { InvoiceDTO, RefundInput, RefundResult } from "./types.js";

/**
 * The slice of Stripe the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation wraps the Stripe SDK.
 */
export interface StripePort {
  getInvoice(id: string): Promise<InvoiceDTO>;
  payInvoice(id: string): Promise<InvoiceDTO>;
  createRefund(input: RefundInput): Promise<RefundResult>;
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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: StripeDeps = { stripe: stripeSdkPort() };
