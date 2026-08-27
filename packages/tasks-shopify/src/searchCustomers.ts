import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { SearchCustomersInput, Customer } from "./types.js";

/** Raw implementation of shopify.searchCustomers. Defaults limit to 20. */
export async function searchCustomersImpl(
  ctx: TaskContext,
  input: SearchCustomersInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Customer[]> {
  return deps.shopify.searchCustomers(input.query, input.limit ?? 20);
}

/** Search customers by a Shopify query string. */
export const searchCustomers = task(
  { name: "shopify.searchCustomers", retry: SHOPIFY_RETRY },
  searchCustomersImpl,
);
