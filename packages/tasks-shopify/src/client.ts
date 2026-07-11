import { createHttpClient, type FetchLike } from "@render-lab/tasks-core";
import type {
  Customer,
  Order,
  OrderLineItem,
  Product,
  ProductInput,
  ProductVariant,
} from "./types.js";

export type { FetchLike };

/**
 * The slice of Shopify the tasks need. Impls depend on this port so they can be
 * unit-tested with a fake; the default implementation is `fetch`-backed. Every
 * method returns a JSON-serializable DTO — never a raw Shopify API response.
 */
export interface ShopifyPort {
  getOrder(id: string): Promise<Order>;
  listOrders(status: string, limit: number): Promise<Order[]>;
  fulfillOrder(
    id: string,
    trackingNumber?: string,
  ): Promise<{ fulfillmentId: string; status: string }>;
  adjustInventory(
    inventoryItemId: string,
    locationId: string,
    delta: number,
  ): Promise<{ available: number }>;
  refundOrder(
    id: string,
    amount?: string,
  ): Promise<{ id: string; amount: string }>;
  cancelOrder(id: string, reason?: string): Promise<Order>;
  getProduct(id: string): Promise<Product>;
  listProducts(limit: number): Promise<Product[]>;
  createProduct(product: ProductInput): Promise<Product>;
  updateProduct(id: string, product: ProductInput): Promise<Product>;
  getCustomer(id: string): Promise<Customer>;
  searchCustomers(query: string, limit: number): Promise<Customer[]>;
}

export interface ShopifyDeps {
  shopify: ShopifyPort;
}

/** Shape of a raw Shopify line item as returned by the Admin REST API. */
interface RawLineItem {
  id?: string | number;
  title?: string;
  quantity?: number;
  sku?: string | null;
}

/** Shape of a raw Shopify order as returned by the Admin REST API. */
interface RawOrder {
  id?: string | number;
  name?: string;
  email?: string | null;
  financial_status?: string;
  fulfillment_status?: string | null;
  total_price?: string;
  currency?: string;
  line_items?: RawLineItem[];
}

function toLineItem(raw: RawLineItem): OrderLineItem {
  return {
    id: raw.id !== undefined ? String(raw.id) : "",
    title: raw.title ?? "",
    quantity: raw.quantity ?? 0,
    sku: raw.sku ?? null,
  };
}

/** Flatten a raw Shopify order into our JSON-serializable DTO. */
export function toOrder(raw: RawOrder): Order {
  return {
    id: raw.id !== undefined ? String(raw.id) : "",
    name: raw.name ?? "",
    email: raw.email ?? null,
    financialStatus: raw.financial_status ?? "",
    fulfillmentStatus: raw.fulfillment_status ?? null,
    totalPrice: raw.total_price ?? "",
    currency: raw.currency ?? "",
    lineItems: Array.isArray(raw.line_items)
      ? raw.line_items.map(toLineItem)
      : [],
  };
}

/** Shape of a raw Shopify product variant as returned by the Admin REST API. */
interface RawVariant {
  id?: string | number;
  price?: string;
  sku?: string | null;
  inventory_quantity?: number;
}

/** Shape of a raw Shopify product as returned by the Admin REST API. */
interface RawProduct {
  id?: string | number;
  title?: string;
  status?: string;
  handle?: string;
  variants?: RawVariant[];
}

/** Shape of a raw Shopify customer as returned by the Admin REST API. */
interface RawCustomer {
  id?: string | number;
  email?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  orders_count?: number;
}

function toVariant(raw: RawVariant): ProductVariant {
  return {
    id: raw.id !== undefined ? String(raw.id) : "",
    price: raw.price ?? "",
    sku: raw.sku ?? null,
    inventoryQuantity: raw.inventory_quantity ?? 0,
  };
}

/** Flatten a raw Shopify product into our JSON-serializable DTO. */
export function toProduct(raw: RawProduct): Product {
  return {
    id: raw.id !== undefined ? String(raw.id) : "",
    title: raw.title ?? "",
    status: raw.status ?? "",
    handle: raw.handle ?? "",
    variants: Array.isArray(raw.variants) ? raw.variants.map(toVariant) : [],
  };
}

/** Flatten a raw Shopify customer into our JSON-serializable DTO. */
export function toCustomer(raw: RawCustomer): Customer {
  return {
    id: raw.id !== undefined ? String(raw.id) : "",
    email: raw.email ?? null,
    firstName: raw.first_name ?? null,
    lastName: raw.last_name ?? null,
    ordersCount: raw.orders_count ?? 0,
  };
}

/** Map our product input DTO to the raw Shopify product body. */
function toRawProduct(product: ProductInput): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (product.title !== undefined) body.title = product.title;
  if (product.status !== undefined) body.status = product.status;
  if (product.handle !== undefined) body.handle = product.handle;
  if (product.variants !== undefined) {
    body.variants = product.variants.map((v) => ({
      ...(v.price !== undefined ? { price: v.price } : {}),
      ...(v.sku !== undefined ? { sku: v.sku } : {}),
      ...(v.inventoryQuantity !== undefined
        ? { inventory_quantity: v.inventoryQuantity }
        : {}),
    }));
  }
  return body;
}

/**
 * Default Shopify port backed by the Admin REST API
 * (`https://<store>/admin/api/2024-10`).
 *
 * The store domain and access token are read lazily on first call (never at
 * import) per ADR-0007, so importing the package does not require
 * `SHOPIFY_STORE` / `SHOPIFY_ACCESS_TOKEN`. A non-2xx response throws a clear
 * error so the durable task retry fires (ADR-0005); vendor-side retries do not
 * exist for raw `fetch`.
 */
export function shopifyFetchPort(
  opts: { fetchImpl?: FetchLike; env?: NodeJS.ProcessEnv } = {},
): ShopifyPort {
  const env = opts.env ?? process.env;

  const token = (): string => {
    const t = env.SHOPIFY_ACCESS_TOKEN;
    if (!t) {
      throw new Error(
        "SHOPIFY_ACCESS_TOKEN is required for the shopify.* tasks " +
          "(shopify.getOrder, listOrders, fulfillOrder, updateInventory).",
      );
    }
    return t;
  };

  const baseUrl = (): string => {
    const store = env.SHOPIFY_STORE;
    if (!store) {
      throw new Error(
        "SHOPIFY_STORE is required for the shopify.* tasks " +
          "(e.g. acme.myshopify.com).",
      );
    }
    return `https://${store}/admin/api/2024-10`;
  };

  const { call } = createHttpClient({
    baseUrl,
    auth: () => ({ "X-Shopify-Access-Token": token() }),
    label: "Shopify API",
    fetchImpl: opts.fetchImpl,
  });

  return {
    async getOrder(id) {
      const data = await call(`/orders/${id}.json`);
      return toOrder(data?.order ?? {});
    },

    async listOrders(status, limit) {
      const params = new URLSearchParams();
      params.set("status", status);
      params.set("limit", String(limit));
      const data = await call(`/orders.json?${params.toString()}`);
      const rows: RawOrder[] = Array.isArray(data?.orders) ? data.orders : [];
      return rows.map(toOrder);
    },

    async fulfillOrder(id, trackingNumber) {
      const data = await call(`/orders/${id}/fulfillments.json`, {
        method: "POST",
        body: {
          fulfillment: {
            ...(trackingNumber !== undefined
              ? { tracking_number: trackingNumber }
              : {}),
            notify_customer: true,
          },
        },
      });
      const f = data?.fulfillment ?? {};
      return {
        fulfillmentId: f.id !== undefined ? String(f.id) : "",
        status: f.status ?? "",
      };
    },

    async adjustInventory(inventoryItemId, locationId, delta) {
      const data = await call(`/inventory_levels/adjust.json`, {
        method: "POST",
        body: {
          inventory_item_id: inventoryItemId,
          location_id: locationId,
          available_adjustment: delta,
        },
      });
      const level = data?.inventory_level ?? {};
      return { available: level.available ?? 0 };
    },

    async refundOrder(id, amount) {
      const data = await call(`/orders/${id}/refunds.json`, {
        method: "POST",
        body: {
          refund: {
            notify: true,
            ...(amount !== undefined
              ? { transactions: [{ amount, kind: "refund" }] }
              : {}),
          },
        },
      });
      const refund = data?.refund ?? {};
      const tx = Array.isArray(refund.transactions)
        ? refund.transactions[0]
        : undefined;
      return {
        id: refund.id !== undefined ? String(refund.id) : "",
        amount: tx?.amount ?? amount ?? "",
      };
    },

    async cancelOrder(id, reason) {
      const data = await call(`/orders/${id}/cancel.json`, {
        method: "POST",
        body: reason !== undefined ? { reason } : {},
      });
      return toOrder(data?.order ?? {});
    },

    async getProduct(id) {
      const data = await call(`/products/${id}.json`);
      return toProduct(data?.product ?? {});
    },

    async listProducts(limit) {
      const params = new URLSearchParams();
      params.set("limit", String(limit));
      const data = await call(`/products.json?${params.toString()}`);
      const rows: RawProduct[] = Array.isArray(data?.products)
        ? data.products
        : [];
      return rows.map(toProduct);
    },

    async createProduct(product) {
      const data = await call(`/products.json`, {
        method: "POST",
        body: { product: toRawProduct(product) },
      });
      return toProduct(data?.product ?? {});
    },

    async updateProduct(id, product) {
      const data = await call(`/products/${id}.json`, {
        method: "PUT",
        body: { product: toRawProduct(product) },
      });
      return toProduct(data?.product ?? {});
    },

    async getCustomer(id) {
      const data = await call(`/customers/${id}.json`);
      return toCustomer(data?.customer ?? {});
    },

    async searchCustomers(query, limit) {
      const params = new URLSearchParams();
      params.set("query", query);
      params.set("limit", String(limit));
      const data = await call(`/customers/search.json?${params.toString()}`);
      const rows: RawCustomer[] = Array.isArray(data?.customers)
        ? data.customers
        : [];
      return rows.map(toCustomer);
    },
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: ShopifyDeps = { shopify: shopifyFetchPort() };
