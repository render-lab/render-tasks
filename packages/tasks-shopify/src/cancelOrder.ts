import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { CancelOrderInput, Order } from "./types.js";

/** Raw implementation of shopify.cancelOrder. */
export async function cancelOrderImpl(
  input: CancelOrderInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Order> {
  return deps.shopify.cancelOrder(input.orderId, input.reason);
}

/** shopify.cancelOrder — cancel an order (optionally with a reason). */
export const cancelOrder = task(
  { name: "shopify.cancelOrder", retry: SHOPIFY_RETRY },
  cancelOrderImpl,
);
