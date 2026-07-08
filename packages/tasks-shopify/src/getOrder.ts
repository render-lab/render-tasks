import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { GetOrderInput, Order } from "./types.js";

/** Raw implementation of shopify.getOrder. */
export async function getOrderImpl(
  input: GetOrderInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Order> {
  return deps.shopify.getOrder(input.orderId);
}

/** shopify.getOrder — fetch a single order (with line items) by id. */
export const getOrder = task(
  { name: "shopify.getOrder", retry: SHOPIFY_RETRY },
  getOrderImpl,
);
