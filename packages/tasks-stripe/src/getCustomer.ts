import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { CustomerDTO, GetCustomerInput } from "./types.js";

/**
 * Raw implementation of stripe.getCustomer. Reads a single customer and maps it
 * to a JSON-serializable DTO.
 */
export async function getCustomerImpl(
  ctx: TaskContext,
  input: GetCustomerInput,
  deps: StripeDeps = defaultDeps,
): Promise<CustomerDTO> {
  return deps.stripe.getCustomer(input.customerId);
}

/** Fetch a customer as a CustomerDTO. */
export const getCustomer = task(
  { name: "stripe.getCustomer", retry: STRIPE_RETRY },
  getCustomerImpl,
);
