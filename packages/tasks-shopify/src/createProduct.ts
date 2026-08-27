import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { CreateProductInput, Product } from "./types.js";

/** Raw implementation of shopify.createProduct. */
export async function createProductImpl(
  ctx: TaskContext,
  input: CreateProductInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Product> {
  return deps.shopify.createProduct(input);
}

/** Create a product (optionally with variants). */
export const createProduct = task(
  { name: "shopify.createProduct", retry: SHOPIFY_RETRY },
  createProductImpl,
);
