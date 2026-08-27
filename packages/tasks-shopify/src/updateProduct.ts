import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { UpdateProductInput, Product } from "./types.js";

/** Raw implementation of shopify.updateProduct. */
export async function updateProductImpl(
  ctx: TaskContext,
  input: UpdateProductInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<Product> {
  const { productId, ...fields } = input;
  return deps.shopify.updateProduct(productId, fields);
}

/** Update a product's fields (and/or variants) by id. */
export const updateProduct = task(
  { name: "shopify.updateProduct", retry: SHOPIFY_RETRY },
  updateProductImpl,
);
