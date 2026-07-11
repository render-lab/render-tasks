// JSON-serializable DTOs for the shopify.* tasks. Never return raw Shopify
// Admin API responses across a task boundary — map them to these shapes in the
// port.

/** A single line item on an order, flattened to the fields a workflow needs. */
export interface OrderLineItem {
  id: string;
  title: string;
  quantity: number;
  /** Stock-keeping unit, or null when the variant has none. */
  sku: string | null;
}

/** A Shopify order, flattened to the fields a workflow needs. */
export interface Order {
  id: string;
  /** Human-facing order name, e.g. "#1001". */
  name: string;
  email: string | null;
  /** "paid", "pending", "refunded", … */
  financialStatus: string;
  /** "fulfilled", "partial", or null when unfulfilled. */
  fulfillmentStatus: string | null;
  totalPrice: string;
  currency: string;
  lineItems: OrderLineItem[];
}

/** GET /orders/{id}.json */
export interface GetOrderInput {
  orderId: string;
}

/** GET /orders.json?status=&limit= */
export interface ListOrdersInput {
  /** Shopify order status filter; defaults to "any". */
  status?: string;
  /** Max orders to return; defaults to 20. */
  limit?: number;
}

/** POST /orders/{id}/fulfillments.json */
export interface FulfillOrderInput {
  orderId: string;
  trackingNumber?: string;
}

export interface FulfillResult {
  orderId: string;
  fulfillmentId: string;
  status: string;
}

/** POST /inventory_levels/adjust.json */
export interface UpdateInventoryInput {
  inventoryItemId: string;
  locationId: string;
  /** Signed adjustment applied to the available count (negative to decrement). */
  delta: number;
}

export interface UpdateInventoryResult {
  inventoryItemId: string;
  available: number;
}

/** POST /orders/{id}/refunds.json */
export interface RefundOrderInput {
  orderId: string;
  /** Amount to refund, e.g. "19.99". When omitted, Shopify refunds nothing extra. */
  amount?: string;
}

export interface RefundResult {
  /** The created refund's id. */
  id: string;
  orderId: string;
  /** The refunded amount as returned by Shopify, e.g. "19.99". */
  amount: string;
}

/** POST /orders/{id}/cancel.json */
export interface CancelOrderInput {
  orderId: string;
  /** Cancellation reason: "customer", "fraud", "inventory", "declined", "other". */
  reason?: string;
}

/** A single variant on a product, flattened to the fields a workflow needs. */
export interface ProductVariant {
  id: string;
  price: string;
  /** Stock-keeping unit, or null when the variant has none. */
  sku: string | null;
  inventoryQuantity: number;
}

/** A Shopify product, flattened to the fields a workflow needs. */
export interface Product {
  id: string;
  title: string;
  /** "active", "draft", or "archived". */
  status: string;
  /** URL handle, e.g. "aerodynamic-widget". */
  handle: string;
  variants: ProductVariant[];
}

/** Fields accepted when creating or updating a variant. */
export interface ProductVariantInput {
  price?: string;
  sku?: string;
  inventoryQuantity?: number;
}

/** Fields accepted when creating or updating a product. */
export interface ProductInput {
  title?: string;
  status?: string;
  handle?: string;
  variants?: ProductVariantInput[];
}

/** GET /products/{id}.json */
export interface GetProductInput {
  productId: string;
}

/** GET /products.json?limit= */
export interface ListProductsInput {
  /** Max products to return; defaults to 20. */
  limit?: number;
}

/** POST /products.json */
export interface CreateProductInput extends ProductInput {
  /** Product title is required when creating. */
  title: string;
}

/** PUT /products/{id}.json */
export interface UpdateProductInput extends ProductInput {
  productId: string;
}

/** A Shopify customer, flattened to the fields a workflow needs. */
export interface Customer {
  id: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  ordersCount: number;
}

/** GET /customers/{id}.json */
export interface GetCustomerInput {
  customerId: string;
}

/** GET /customers/search.json?query= */
export interface SearchCustomersInput {
  /** Shopify customer search query, e.g. "email:jane@example.com" or "Jane". */
  query: string;
  /** Max customers to return; defaults to 20. */
  limit?: number;
}
