import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type StripeDeps } from "./client.js";
import { STRIPE_RETRY } from "./retry.js";
import type { CreateCustomerInput, CustomerDTO } from "./types.js";

/**
 * Raw implementation of stripe.createCustomer. Creates a customer and returns
 * it as a JSON-serializable DTO.
 */
export async function createCustomerImpl(
  ctx: TaskContext,
  input: CreateCustomerInput,
  deps: StripeDeps = defaultDeps,
): Promise<CustomerDTO> {
  return deps.stripe.createCustomer(input);
}

/** Create a customer and return a CustomerDTO. */
export const createCustomer = task(
  { name: "stripe.createCustomer", retry: STRIPE_RETRY },
  createCustomerImpl,
);
