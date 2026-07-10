// JSON-serializable DTOs for the stripe.* tasks. Never a Stripe SDK object
// crosses a task boundary — the port maps every response to one of these.

export interface InvoiceDTO {
  id: string;
  customerId: string;
  amountDue: number;
  currency: string;
  status: string;
  attemptCount: number;
  hostedInvoiceUrl?: string;
}

export interface GetFailedInvoiceInput {
  invoiceId: string;
}

export interface RetryChargeInput {
  invoiceId: string;
}

export interface RetryChargeResult {
  invoiceId: string;
  status: string;
  paid: boolean;
  attemptCount: number;
}

export type DunningOutcome = "recovered" | "retrying" | "exhausted";

export interface DunningStepInput {
  invoiceId: string;
  /** Maximum payment attempts before the invoice is considered exhausted. Default 4. */
  maxAttempts?: number;
}

export interface DunningStepResult {
  invoiceId: string;
  outcome: DunningOutcome;
  attemptCount: number;
  amountDue: number;
  currency: string;
  hostedInvoiceUrl?: string;
}

export interface RefundInput {
  chargeId?: string;
  paymentIntentId?: string;
  amount?: number;
  reason?: "duplicate" | "fraudulent" | "requested_by_customer";
}

export interface RefundResult {
  refundId: string;
  status: string;
  amount: number;
  currency: string;
}

/** A verified Stripe webhook event, flattened for a task boundary. */
export interface WebhookEventDTO {
  id: string;
  type: string;
  verified: true;
  /** The event payload's `data.object`, already plain JSON from Stripe. */
  data: Record<string, unknown>;
}

export interface VerifyWebhookInput {
  /** Raw request body exactly as received — do not parse before verifying. */
  payload: string;
  /** Value of the `Stripe-Signature` header. */
  signature: string;
  /** Signing secret; defaults to `STRIPE_WEBHOOK_SECRET` when omitted. */
  secret?: string;
}

export interface CustomerDTO {
  id: string;
  email: string;
  name: string;
  metadata: Record<string, string>;
}

export interface GetCustomerInput {
  customerId: string;
}

export interface CreateCustomerInput {
  email: string;
  name?: string;
  metadata?: Record<string, string>;
}

export interface SubscriptionItemDTO {
  priceId: string;
  quantity: number;
}

export interface SubscriptionDTO {
  id: string;
  status: string;
  customerId: string;
  /** Unix timestamp (seconds) when the current billing period ends. */
  currentPeriodEnd: number;
  items: SubscriptionItemDTO[];
}

export interface ListSubscriptionsInput {
  customerId: string;
  /** Stripe subscription status filter, e.g. `"active"`, `"canceled"`, `"all"`. */
  status?: string;
}

export interface CancelSubscriptionInput {
  subscriptionId: string;
  /** Cancel at the end of the current period instead of immediately. */
  atPeriodEnd?: boolean;
}

export interface CreateInvoiceInput {
  customerId: string;
  /** Let Stripe auto-finalize and attempt payment. */
  autoAdvance?: boolean;
}

export interface PaymentIntentDTO {
  id: string;
  clientSecret: string;
  status: string;
  amount: number;
  currency: string;
}

export interface CreatePaymentIntentInput {
  /** Amount in the currency's smallest unit (e.g. cents). */
  amount: number;
  currency: string;
  customerId?: string;
  metadata?: Record<string, string>;
}

export interface CheckoutLineItem {
  priceId: string;
  quantity: number;
}

export interface CheckoutSessionDTO {
  id: string;
  url: string;
}

export interface CreateCheckoutSessionInput {
  lineItems: CheckoutLineItem[];
  successUrl: string;
  cancelUrl: string;
  /** Checkout mode; defaults to `"payment"`. */
  mode?: "payment" | "subscription" | "setup";
}
