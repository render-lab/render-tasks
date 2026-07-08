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
