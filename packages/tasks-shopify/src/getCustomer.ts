import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { GetCustomerInput, Customer } from "./types.js";

/** Raw implementation of shopify.getCustomer. */
export async function getCustomerImpl(
  ctx: TaskContext,
  input: GetCustomerInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Customer> {
  return deps.shopify.getCustomer(input.customerId);
}

/** Fetch a single customer by id. */
export const getCustomer = task(
  { name: "shopify.getCustomer", retry: SHOPIFY_RETRY },
  getCustomerImpl,
);
