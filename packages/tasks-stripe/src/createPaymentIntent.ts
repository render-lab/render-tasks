import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { CreatePaymentIntentInput, PaymentIntentDTO } from "./types.js";

/**
 * Raw implementation of stripe.createPaymentIntent. Creates a payment intent
 * and returns its id, client secret, and status as a JSON-serializable DTO.
 */
export async function createPaymentIntentImpl(
  ctx: TaskContext,
  input: CreatePaymentIntentInput,
  deps: StripeDeps = defaultDeps,
): Promise<PaymentIntentDTO> {
  return deps.stripe.createPaymentIntent(input);
}

/** Create a payment intent. */
export const createPaymentIntent = task(
  { name: "stripe.createPaymentIntent", retry: STRIPE_RETRY },
  createPaymentIntentImpl,
);
