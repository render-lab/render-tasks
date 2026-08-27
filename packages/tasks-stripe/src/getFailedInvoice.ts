import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { GetFailedInvoiceInput, InvoiceDTO } from "./types.js";

/**
 * Raw implementation of stripe.getFailedInvoice. Reads a single invoice and
 * maps it to a JSON-serializable DTO. The caller decides what "failed" means;
 * this is a plain reader so it never surprises consumers by filtering.
 */
export async function getFailedInvoiceImpl(
  ctx: TaskContext,
  input: GetFailedInvoiceInput,
  deps: StripeDeps = defaultDeps,
): Promise<InvoiceDTO> {
  return deps.stripe.getInvoice(input.invoiceId);
}

/** Fetch an invoice as an InvoiceDTO. */
export const getFailedInvoice = task(
  { name: "stripe.getFailedInvoice", retry: STRIPE_RETRY },
  getFailedInvoiceImpl,
);
