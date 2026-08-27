import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type ShopifyDeps } from "./client.js";
import { SHOPIFY_RETRY } from "./retry.js";
import type { UpdateInventoryInput, UpdateInventoryResult } from "./types.js";

/** Raw implementation of shopify.updateInventory. */
export async function updateInventoryImpl(
  ctx: TaskContext,
  input: UpdateInventoryInput,
  deps: ShopifyDeps = defaultDeps,
): Promise<UpdateInventoryResult> {
  const result = await deps.shopify.adjustInventory(
    input.inventoryItemId,
    input.locationId,
    input.delta,
  );
  return {
    inventoryItemId: input.inventoryItemId,
    available: result.available,
  };
}

/** Adjust an inventory item's available count at a location. */
export const updateInventory = task(
  { name: "shopify.updateInventory", retry: SHOPIFY_RETRY },
  updateInventoryImpl,
);
