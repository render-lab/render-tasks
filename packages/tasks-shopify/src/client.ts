import type { Order, OrderLineItem } from "./types.js";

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
}

export interface ShopifyDeps {
  shopify: ShopifyPort;
}

/** Minimal fetch shape the Shopify port uses (JSON responses). */
export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<any>;
}>;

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
  const doFetch = opts.fetchImpl ?? (fetch as unknown as FetchLike);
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

  const call = async (
    path: string,
    init?: { method?: string; body?: unknown },
  ): Promise<any> => {
    const res = await doFetch(`${baseUrl()}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        "X-Shopify-Access-Token": token(),
        "content-type": "application/json",
      },
      ...(init?.body !== undefined
        ? { body: JSON.stringify(init.body) }
        : {}),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `Shopify API ${path} failed: ${res.status} ${detail}`.trim(),
      );
    }
    return res.json();
  };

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
  };
}

/** Default deps used by the wrapped tasks in production. */
export const defaultDeps: ShopifyDeps = { shopify: shopifyFetchPort() };
