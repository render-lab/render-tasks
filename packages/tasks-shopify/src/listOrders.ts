import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { ListOrdersInput, Order } from "./types.js";

/** Raw implementation of shopify.listOrders. Defaults status to "any", limit to 20. */
export async function listOrdersImpl(
  input: ListOrdersInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Order[]> {
  return deps.shopify.listOrders(input.status ?? "any", input.limit ?? 20);
}

/** shopify.listOrders — list orders filtered by status. */
export const listOrders = task(
  { name: "shopify.listOrders", retry: SHOPIFY_RETRY },
  listOrdersImpl,
);
