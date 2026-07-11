// @render-lab/tasks-shopify — durable Shopify tasks.
//
// Importing this module registers the shopify.* tasks — orders
// (getOrder, listOrders, fulfillOrder, refundOrder, cancelOrder),
// inventory (updateInventory), products (getProduct, listProducts,
// createProduct, updateProduct), and customers (getCustomer,
// searchCustomers) — with the Workflows TaskRegistry as a side effect.

export * from "./types.js";
export {
  shopifyFetchPort,
  toOrder,
  toProduct,
  toCustomer,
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
export { refundOrder, refundOrderImpl } from "./refundOrder.js";
export { cancelOrder, cancelOrderImpl } from "./cancelOrder.js";
export { getProduct, getProductImpl } from "./getProduct.js";
export { listProducts, listProductsImpl } from "./listProducts.js";
export { createProduct, createProductImpl } from "./createProduct.js";
export { updateProduct, updateProductImpl } from "./updateProduct.js";
export { getCustomer, getCustomerImpl } from "./getCustomer.js";
export { searchCustomers, searchCustomersImpl } from "./searchCustomers.js";
