import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { FulfillOrderInput, FulfillResult } from "./types.js";

/** Raw implementation of shopify.fulfillOrder. */
export async function fulfillOrderImpl(
  ctx: TaskContext,
  input: FulfillOrderInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<FulfillResult> {
  const result = await deps.shopify.fulfillOrder(
    input.orderId,
    input.trackingNumber,
  );
  return {
    orderId: input.orderId,
    fulfillmentId: result.fulfillmentId,
    status: result.status,
  };
}

/** Create a fulfillment for an order (optionally with tracking). */
export const fulfillOrder = task(
  { name: "shopify.fulfillOrder", retry: SHOPIFY_RETRY },
  fulfillOrderImpl,
);
