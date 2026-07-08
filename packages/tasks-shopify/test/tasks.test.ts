import { describe, expect, it, vi } from "vitest";
import { getOrderImpl } from "../src/getOrder.js";
import { listOrdersImpl } from "../src/listOrders.js";
import { fulfillOrderImpl } from "../src/fulfillOrder.js";
import { updateInventoryImpl } from "../src/updateInventory.js";
import type { ShopifyDeps, ShopifyPort } from "../src/client.js";
import type { Order } from "../src/types.js";

const order: Order = {
  id: "gid-450789469",
  name: "#1001",
  email: "customer@example.com",
  financialStatus: "paid",
  fulfillmentStatus: null,
  totalPrice: "199.00",
  currency: "USD",
  lineItems: [
    { id: "li-1", title: "Aerodynamic Widget", quantity: 2, sku: "AW-01" },
    { id: "li-2", title: "Mystery Box", quantity: 1, sku: null },
  ],
};

/** Build fake deps from a partial port, defaulting unused methods to throwers. */
function fakeDeps(port: Partial<ShopifyPort>): ShopifyDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    shopify: {
      getOrder: port.getOrder ?? (notCalled("getOrder") as any),
      listOrders: port.listOrders ?? (notCalled("listOrders") as any),
      fulfillOrder: port.fulfillOrder ?? (notCalled("fulfillOrder") as any),
      adjustInventory:
        port.adjustInventory ?? (notCalled("adjustInventory") as any),
    },
  };
}

describe("getOrderImpl", () => {
  it("delegates to the port by orderId and returns the DTO with line items unchanged", async () => {
    const getOrder = vi.fn(async () => order);

    const res = await getOrderImpl(
      { orderId: "450789469" },
      fakeDeps({ getOrder }),
    );

    expect(getOrder).toHaveBeenCalledWith("450789469");
    expect(res).toEqual(order);
    expect(res.lineItems).toHaveLength(2);
    expect(res.lineItems[1].sku).toBeNull();
  });
});

describe("listOrdersImpl", () => {
  it("passes status/limit to the port and returns the DTOs unchanged", async () => {
    const listOrders = vi.fn(async () => [order]);

    const res = await listOrdersImpl(
      { status: "open", limit: 5 },
      fakeDeps({ listOrders }),
    );

    expect(listOrders).toHaveBeenCalledWith("open", 5);
    expect(res).toEqual([order]);
  });

  it("defaults status to 'any' and limit to 20 when omitted", async () => {
    const listOrders = vi.fn(async () => []);

    await listOrdersImpl({}, fakeDeps({ listOrders }));

    expect(listOrders).toHaveBeenCalledWith("any", 20);
  });
});

describe("fulfillOrderImpl", () => {
  it("fulfills the order and echoes the fulfillment id and status", async () => {
    const fulfillOrder = vi.fn(async () => ({
      fulfillmentId: "f-1",
      status: "success",
    }));

    const res = await fulfillOrderImpl(
      { orderId: "450789469", trackingNumber: "1Z999" },
      fakeDeps({ fulfillOrder }),
    );

    expect(fulfillOrder).toHaveBeenCalledWith("450789469", "1Z999");
    expect(res).toEqual({
      orderId: "450789469",
      fulfillmentId: "f-1",
      status: "success",
    });
  });

  it("forwards undefined tracking number when omitted", async () => {
    const fulfillOrder = vi.fn(async () => ({
      fulfillmentId: "f-2",
      status: "success",
    }));

    await fulfillOrderImpl({ orderId: "450789469" }, fakeDeps({ fulfillOrder }));

    expect(fulfillOrder).toHaveBeenCalledWith("450789469", undefined);
  });
});

describe("updateInventoryImpl", () => {
  it("adjusts inventory by delta at the location and echoes the new available count", async () => {
    const adjustInventory = vi.fn(async () => ({ available: 8 }));

    const res = await updateInventoryImpl(
      { inventoryItemId: "inv-1", locationId: "loc-1", delta: -2 },
      fakeDeps({ adjustInventory }),
    );

    expect(adjustInventory).toHaveBeenCalledWith("inv-1", "loc-1", -2);
    expect(res).toEqual({ inventoryItemId: "inv-1", available: 8 });
  });
});
