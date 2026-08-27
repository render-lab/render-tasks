import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { RetryChargeInput, RetryChargeResult } from "./types.js";

/**
 * Raw implementation of stripe.retryCharge. Attempts payment on an invoice and
 * reports the resulting status. A pure writer — it always attempts the charge.
 */
export async function retryChargeImpl(
  ctx: TaskContext,
  input: RetryChargeInput,
  deps: StripeDeps = defaultDeps,
): Promise<RetryChargeResult> {
  const invoice = await deps.stripe.payInvoice(input.invoiceId);
  return {
    invoiceId: invoice.id,
    status: invoice.status,
    paid: invoice.status === "paid",
    attemptCount: invoice.attemptCount,
  };
}

/** Attempt payment on an open invoice. */
export const retryCharge = task(
  { name: "stripe.retryCharge", retry: STRIPE_RETRY },
  retryChargeImpl,
);
