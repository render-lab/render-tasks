# @render-lab/tasks-shopify

Durable Shopify tasks for [Render Workflows](https://render.com/docs/workflows).

```ts
import {
  getOrder,
  listOrders,
  fulfillOrder,
  updateInventory,
} from "@render-lab/tasks-shopify";
```

| Task                      | Input                                          | Output                  |
| ------------------------- | ---------------------------------------------- | ----------------------- |
| `shopify.getOrder`        | `{ orderId }`                                  | `Order`                 |
| `shopify.listOrders`      | `{ status?, limit? }`                          | `Order[]`               |
| `shopify.fulfillOrder`    | `{ orderId, trackingNumber? }`                 | `FulfillResult`         |
| `shopify.updateInventory` | `{ inventoryItemId, locationId, delta }`       | `UpdateInventoryResult` |

`listOrders` defaults `status` to `"any"` and `limit` to `20`.

All tasks return JSON-serializable DTOs (`Order`, `OrderLineItem`, `FulfillResult`, `UpdateInventoryResult`) — never raw Shopify API responses. The default port is `fetch`-backed against the Shopify Admin REST API at `https://<store>/admin/api/2024-10`, authenticated with the `X-Shopify-Access-Token` header.

## Install

```bash
pnpm add @render-lab/tasks-shopify @renderinc/sdk
```

`@renderinc/sdk` is a peer dependency. The package has no vendor dependency — it uses the global `fetch`.

## Environment contract

Credentials are read **lazily at the first API call**, never at import (ADR-0007), so importing the package for one task never requires another's secret.

| Variable               | Required | Purpose                                                                   |
| ---------------------- | -------- | ------------------------------------------------------------------------- |
| `SHOPIFY_STORE`        | yes      | Store domain used as the API host, e.g. `acme.myshopify.com`.             |
| `SHOPIFY_ACCESS_TOKEN` | yes      | Admin API access token, sent as `X-Shopify-Access-Token: …`.              |

## Extending & testing

Every operation exports the wrapped task and its raw `*Impl`. The impls depend on a small `ShopifyPort` interface, so they unit-test without touching the network:

```ts
import { getOrderImpl, type ShopifyPort } from "@render-lab/tasks-shopify";

const shopify: Partial<ShopifyPort> = {
  getOrder: async () => ({
    id: "450789469",
    name: "#1001",
    email: "customer@example.com",
    financialStatus: "paid",
    fulfillmentStatus: null,
    totalPrice: "199.00",
    currency: "USD",
    lineItems: [{ id: "li-1", title: "Widget", quantity: 2, sku: "AW-01" }],
  }),
};
await getOrderImpl({ orderId: "450789469" }, { shopify } as any);
```

Run the tests with `pnpm -C packages/tasks-shopify test`.
