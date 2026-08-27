import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type {
  DunningOutcome,
  DunningStepInput,
  DunningStepResult,
} from "./types.js";

const DEFAULT_MAX_ATTEMPTS = 4;

/**
 * Raw implementation of stripe.dunningStep — one turn of a dunning cycle: read
 * the invoice, attempt payment, and classify the outcome.
 *
 * - `paid` → "recovered"
 * - unpaid and `attemptCount >= maxAttempts` → "exhausted"
 * - unpaid with attempts remaining → "retrying"
 *
 * The workflow orchestrates the schedule between steps; this task is a single,
 * idempotent turn so each attempt is one observable durable run.
 */
export async function dunningStepImpl(
  ctx: TaskContext,
  input: DunningStepInput,
  deps: StripeDeps = defaultDeps,
): Promise<DunningStepResult> {
  const maxAttempts = input.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;

  // Read current state, then attempt the charge. We report from the post-attempt
  // invoice since it carries the freshest status and attempt count.
  await deps.stripe.getInvoice(input.invoiceId);
  const invoice = await deps.stripe.payInvoice(input.invoiceId);

  let outcome: DunningOutcome;
  if (invoice.status === "paid") {
    outcome = "recovered";
  } else if (invoice.attemptCount >= maxAttempts) {
    outcome = "exhausted";
  } else {
    outcome = "retrying";
  }

  return {
    invoiceId: invoice.id,
    outcome,
    attemptCount: invoice.attemptCount,
    amountDue: invoice.amountDue,
    currency: invoice.currency,
    ...(invoice.hostedInvoiceUrl
      ? { hostedInvoiceUrl: invoice.hostedInvoiceUrl }
      : {}),
  };
}

/** Attempt payment and classify the dunning outcome. */
export const dunningStep = task(
  { name: "stripe.dunningStep", retry: STRIPE_RETRY },
  dunningStepImpl,
);
