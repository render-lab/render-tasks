import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { RefundOrderInput, RefundResult } from "./types.js";

/** Raw implementation of shopify.refundOrder. */
export async function refundOrderImpl(
  input: RefundOrderInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<RefundResult> {
  const result = await deps.shopify.refundOrder(input.orderId, input.amount);
  return {
    id: result.id,
    orderId: input.orderId,
    amount: result.amount,
  };
}

/** shopify.refundOrder — create a refund on an order (optionally for an amount). */
export const refundOrder = task(
  { name: "shopify.refundOrder", retry: SHOPIFY_RETRY },
  refundOrderImpl,
);
