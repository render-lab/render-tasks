import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type {
  CheckoutSessionDTO,
  CreateCheckoutSessionInput,
} from "./types.js";

/**
 * Raw implementation of stripe.createCheckoutSession. Creates a hosted Checkout
 * session and returns its id and redirect url as a JSON-serializable DTO.
 */
export async function createCheckoutSessionImpl(
  input: CreateCheckoutSessionInput,
  deps: StripeDeps = defaultDeps,
): Promise<CheckoutSessionDTO> {
  return deps.stripe.createCheckoutSession(input);
}

/** stripe.createCheckoutSession — create a hosted Checkout session. */
export const createCheckoutSession = task(
  { name: "stripe.createCheckoutSession", retry: STRIPE_RETRY },
  createCheckoutSessionImpl,
);
