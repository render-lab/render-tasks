import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { CreateInvoiceInput, InvoiceDTO } from "./types.js";

/**
 * Raw implementation of stripe.createInvoice. Creates a draft invoice for a
 * customer and maps it to a JSON-serializable DTO. Set `autoAdvance` to let
 * Stripe finalize and attempt collection on its own schedule.
 */
export async function createInvoiceImpl(
  ctx: TaskContext,
  input: CreateInvoiceInput,
  deps: StripeDeps = defaultDeps,
): Promise<InvoiceDTO> {
  return deps.stripe.createInvoice(input);
}

/** Create an invoice as an InvoiceDTO. */
export const createInvoice = task(
  { name: "stripe.createInvoice", retry: STRIPE_RETRY },
  createInvoiceImpl,
);
