import { task } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { CreateProductInput, Product } from "./types.js";

/** Raw implementation of shopify.createProduct. */
export async function createProductImpl(
  input: CreateProductInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Product> {
  return deps.shopify.createProduct(input);
}

/** shopify.createProduct — create a product (optionally with variants). */
export const createProduct = task(
  { name: "shopify.createProduct", retry: SHOPIFY_RETRY },
  createProductImpl,
);
