// @render-lab/tasks-shopify — durable Shopify tasks.
//
// Importing this module registers shopify.getOrder, shopify.listOrders,
// shopify.fulfillOrder, and shopify.updateInventory with the Workflows
// TaskRegistry as a side effect.

export * from "./types.js";
export {
  shopifyFetchPort,
  toOrder,
  defaultDeps,
  type ShopifyPort,
  type ShopifyDeps,
  type FetchLike,
} from "./client.js";
export { SHOPIFY_RETRY } from "./retry.js";
export { getOrder, getOrderImpl } from "./getOrder.js";
export { listOrders, listOrdersImpl } from "./listOrders.js";
export { fulfillOrder, fulfillOrderImpl } from "./fulfillOrder.js";
export { updateInventory, updateInventoryImpl } from "./updateInventory.js";
