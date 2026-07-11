import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { ListProductsInput, Product } from "./types.js";

/** Raw implementation of shopify.listProducts. Defaults limit to 20. */
export async function listProductsImpl(
  input: ListProductsInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Product[]> {
  return deps.shopify.listProducts(input.limit ?? 20);
}

/** shopify.listProducts — list products. */
export const listProducts = task(
  { name: "shopify.listProducts", retry: SHOPIFY_RETRY },
  listProductsImpl,
);
