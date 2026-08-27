import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { getOrderImpl } from "../src/getOrder.js";
import { listOrdersImpl } from "../src/listOrders.js";
import { fulfillOrderImpl } from "../src/fulfillOrder.js";
import { updateInventoryImpl } from "../src/updateInventory.js";
import { refundOrderImpl } from "../src/refundOrder.js";
import { cancelOrderImpl } from "../src/cancelOrder.js";
import { getProductImpl } from "../src/getProduct.js";
import { listProductsImpl } from "../src/listProducts.js";
import { createProductImpl } from "../src/createProduct.js";
import { updateProductImpl } from "../src/updateProduct.js";
import { getCustomerImpl } from "../src/getCustomer.js";
import { searchCustomersImpl } from "../src/searchCustomers.js";
import type { ShopifyDeps, ShopifyPort } from "../src/client.js";
import type { Customer, Order, Product } from "../src/types.js";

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

const product: Product = {
  id: "gid-2001",
  title: "Aerodynamic Widget",
  status: "active",
  handle: "aerodynamic-widget",
  variants: [
    { id: "v-1", price: "19.99", sku: "AW-01", inventoryQuantity: 12 },
    { id: "v-2", price: "24.99", sku: null, inventoryQuantity: 0 },
  ],
};

const customer: Customer = {
  id: "gid-3001",
  email: "jane@example.com",
  firstName: "Jane",
  lastName: "Doe",
  ordersCount: 4,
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
      refundOrder: port.refundOrder ?? (notCalled("refundOrder") as any),
      cancelOrder: port.cancelOrder ?? (notCalled("cancelOrder") as any),
      getProduct: port.getProduct ?? (notCalled("getProduct") as any),
      listProducts: port.listProducts ?? (notCalled("listProducts") as any),
      createProduct: port.createProduct ?? (notCalled("createProduct") as any),
      updateProduct: port.updateProduct ?? (notCalled("updateProduct") as any),
      getCustomer: port.getCustomer ?? (notCalled("getCustomer") as any),
      searchCustomers:
        port.searchCustomers ?? (notCalled("searchCustomers") as any),
    },
  };
}

describe("getOrderImpl", () => {
  it("delegates to the port by orderId and returns the DTO with line items unchanged", async () => {
    const getOrder = vi.fn(async () => order);

    const res = await getOrderImpl(
      fakeCtx(),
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
      fakeCtx(),
      { status: "open", limit: 5 },
      fakeDeps({ listOrders }),
    );

    expect(listOrders).toHaveBeenCalledWith("open", 5);
    expect(res).toEqual([order]);
  });

  it("defaults status to 'any' and limit to 20 when omitted", async () => {
    const listOrders = vi.fn(async () => []);

    await listOrdersImpl(fakeCtx(), {}, fakeDeps({ listOrders }));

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
      fakeCtx(),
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

    await fulfillOrderImpl(fakeCtx(), { orderId: "450789469" }, fakeDeps({ fulfillOrder }));

    expect(fulfillOrder).toHaveBeenCalledWith("450789469", undefined);
  });
});

describe("updateInventoryImpl", () => {
  it("adjusts inventory by delta at the location and echoes the new available count", async () => {
    const adjustInventory = vi.fn(async () => ({ available: 8 }));

    const res = await updateInventoryImpl(
      fakeCtx(),
      { inventoryItemId: "inv-1", locationId: "loc-1", delta: -2 },
      fakeDeps({ adjustInventory }),
    );

    expect(adjustInventory).toHaveBeenCalledWith("inv-1", "loc-1", -2);
    expect(res).toEqual({ inventoryItemId: "inv-1", available: 8 });
  });
});

describe("refundOrderImpl", () => {
  it("refunds the order and echoes the order id with the refund id and amount", async () => {
    const refundOrder = vi.fn(async () => ({ id: "r-1", amount: "19.99" }));

    const res = await refundOrderImpl(
      fakeCtx(),
      { orderId: "450789469", amount: "19.99" },
      fakeDeps({ refundOrder }),
    );

    expect(refundOrder).toHaveBeenCalledWith("450789469", "19.99");
    expect(res).toEqual({ id: "r-1", orderId: "450789469", amount: "19.99" });
  });

  it("forwards undefined amount when omitted", async () => {
    const refundOrder = vi.fn(async () => ({ id: "r-2", amount: "" }));

    await refundOrderImpl(fakeCtx(), { orderId: "450789469" }, fakeDeps({ refundOrder }));

    expect(refundOrder).toHaveBeenCalledWith("450789469", undefined);
  });
});

describe("cancelOrderImpl", () => {
  it("cancels the order by id and returns the order DTO", async () => {
    const cancelOrder = vi.fn(async () => order);

    const res = await cancelOrderImpl(
      fakeCtx(),
      { orderId: "450789469", reason: "customer" },
      fakeDeps({ cancelOrder }),
    );

    expect(cancelOrder).toHaveBeenCalledWith("450789469", "customer");
    expect(res).toEqual(order);
  });

  it("forwards undefined reason when omitted", async () => {
    const cancelOrder = vi.fn(async () => order);

    await cancelOrderImpl(fakeCtx(), { orderId: "450789469" }, fakeDeps({ cancelOrder }));

    expect(cancelOrder).toHaveBeenCalledWith("450789469", undefined);
  });
});

describe("getProductImpl", () => {
  it("delegates to the port by productId and returns the DTO with variants unchanged", async () => {
    const getProduct = vi.fn(async () => product);

    const res = await getProductImpl(
      fakeCtx(),
      { productId: "2001" },
      fakeDeps({ getProduct }),
    );

    expect(getProduct).toHaveBeenCalledWith("2001");
    expect(res).toEqual(product);
    expect(res.variants).toHaveLength(2);
    expect(res.variants[1].sku).toBeNull();
  });
});

describe("listProductsImpl", () => {
  it("passes limit to the port and returns the DTOs unchanged", async () => {
    const listProducts = vi.fn(async () => [product]);

    const res = await listProductsImpl(
      fakeCtx(),
      { limit: 5 },
      fakeDeps({ listProducts }),
    );

    expect(listProducts).toHaveBeenCalledWith(5);
    expect(res).toEqual([product]);
  });

  it("defaults limit to 20 when omitted", async () => {
    const listProducts = vi.fn(async () => []);

    await listProductsImpl(fakeCtx(), {}, fakeDeps({ listProducts }));

    expect(listProducts).toHaveBeenCalledWith(20);
  });
});

describe("createProductImpl", () => {
  it("passes the product input to the port and returns the created DTO", async () => {
    const createProduct = vi.fn(async () => product);

    const input = {
      title: "Aerodynamic Widget",
      status: "active",
      variants: [{ price: "19.99", sku: "AW-01" }],
    };
    const res = await createProductImpl(fakeCtx(), input, fakeDeps({ createProduct }));

    expect(createProduct).toHaveBeenCalledWith(input);
    expect(res).toEqual(product);
  });
});

describe("updateProductImpl", () => {
  it("strips productId and passes the remaining fields to the port", async () => {
    const updateProduct = vi.fn(async () => product);

    const res = await updateProductImpl(
      fakeCtx(),
      { productId: "2001", title: "New Title", status: "draft" },
      fakeDeps({ updateProduct }),
    );

    expect(updateProduct).toHaveBeenCalledWith("2001", {
      title: "New Title",
      status: "draft",
    });
    expect(res).toEqual(product);
  });
});

describe("getCustomerImpl", () => {
  it("delegates to the port by customerId and returns the DTO", async () => {
    const getCustomer = vi.fn(async () => customer);

    const res = await getCustomerImpl(
      fakeCtx(),
      { customerId: "3001" },
      fakeDeps({ getCustomer }),
    );

    expect(getCustomer).toHaveBeenCalledWith("3001");
    expect(res).toEqual(customer);
  });
});

describe("searchCustomersImpl", () => {
  it("passes query/limit to the port and returns the DTOs unchanged", async () => {
    const searchCustomers = vi.fn(async () => [customer]);

    const res = await searchCustomersImpl(
      fakeCtx(),
      { query: "email:jane@example.com", limit: 5 },
      fakeDeps({ searchCustomers }),
    );

    expect(searchCustomers).toHaveBeenCalledWith("email:jane@example.com", 5);
    expect(res).toEqual([customer]);
  });

  it("defaults limit to 20 when omitted", async () => {
    const searchCustomers = vi.fn(async () => []);

    await searchCustomersImpl(fakeCtx(), { query: "Jane" }, fakeDeps({ searchCustomers }));

    expect(searchCustomers).toHaveBeenCalledWith("Jane", 20);
  });
});
