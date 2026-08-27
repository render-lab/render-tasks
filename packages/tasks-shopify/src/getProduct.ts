import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { GetProductInput, Product } from "./types.js";

/** Raw implementation of shopify.getProduct. */
export async function getProductImpl(
  ctx: TaskContext,
  input: GetProductInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Product> {
  return deps.shopify.getProduct(input.productId);
}

/** Fetch a single product (with variants) by id. */
export const getProduct = task(
  { name: "shopify.getProduct", retry: SHOPIFY_RETRY },
  getProductImpl,
);
