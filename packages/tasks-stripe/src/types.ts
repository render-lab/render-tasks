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
