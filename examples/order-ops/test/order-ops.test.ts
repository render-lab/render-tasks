import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { ShopifyDeps, ShopifyPort, Order } from "@render-lab/tasks-shopify";
import { getOrderImpl, fulfillOrderImpl, updateInventoryImpl } from "@render-lab/tasks-shopify";
import type { EmailDeps, EmailPort } from "@render-lab/tasks-resend";
import { sendImpl } from "@render-lab/tasks-resend";
import type { SlackDeps, SlackPort } from "@render-lab/tasks-slack";
import { postMessageImpl } from "@render-lab/tasks-slack";
import { runOrderOps, type OrderOpsConfig, type OrderOpsSteps } from "../src/pipeline.js";

const order: Order = {
  id: "450789469",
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

/** Build fake Shopify deps from a partial port, defaulting unused methods to throwers. */
function fakeShopify(port: Partial<ShopifyPort>): ShopifyDeps {
  const notCalled = (name: string) => async () => {
    throw new Error(`unexpected call to ${name}`);
  };
  return {
    shopify: {
      getOrder: port.getOrder ?? (notCalled("getOrder") as any),
      listOrders: port.listOrders ?? (notCalled("listOrders") as any),
      fulfillOrder: port.fulfillOrder ?? (notCalled("fulfillOrder") as any),
      adjustInventory: port.adjustInventory ?? (notCalled("adjustInventory") as any),
    },
  };
}

const cfg: OrderOpsConfig = {
  orderId: "450789469",
  trackingNumber: "1Z999",
  fromEmail: "orders@acme.test",
  locationId: "loc-1",
  slackChannel: "#ops",
};

describe("runOrderOps (composition)", () => {
  it("fulfills the order, adjusts inventory per item, emails a receipt, and alerts Slack", async () => {
    const getOrder = vi.fn(async () => order);
    const fulfillOrder = vi.fn(async () => ({ fulfillmentId: "f-1", status: "success" }));
    const adjustInventory = vi.fn(async () => ({ available: 5 }));
    const shopifyDeps = fakeShopify({ getOrder, fulfillOrder, adjustInventory });

    const emailSend = vi.fn(async () => ({ id: "email-1", delivered: true }));
    const emailDeps: EmailDeps = { email: { send: emailSend } as EmailPort };

    const slackPost = vi.fn(async () => true);
    const slackDeps: SlackDeps = { slack: { post: slackPost } as SlackPort };

    const steps: OrderOpsSteps = {
      getOrder: (input) => getOrderImpl(fakeCtx(), input, shopifyDeps),
      fulfillOrder: (input) => fulfillOrderImpl(fakeCtx(), input, shopifyDeps),
      updateInventory: (input) => updateInventoryImpl(fakeCtx(), input, shopifyDeps),
      send: (input) => sendImpl(fakeCtx(), input, emailDeps),
      postMessage: (input) => postMessageImpl(fakeCtx(), input, slackDeps),
    };

    const result = await runOrderOps(fakeCtx(), cfg, steps);

    // Fulfillment happened, with the tracking number.
    expect(fulfillOrder).toHaveBeenCalledWith("450789469", "1Z999");

    // Inventory adjusted once per line item, decrementing by the ordered quantity.
    expect(adjustInventory).toHaveBeenCalledTimes(2);
    expect(adjustInventory).toHaveBeenNthCalledWith(1, "li-1", "loc-1", -2);
    expect(adjustInventory).toHaveBeenNthCalledWith(2, "li-2", "loc-1", -1);

    // A receipt email was sent to the order's email from the configured sender.
    expect(emailSend).toHaveBeenCalledTimes(1);
    const sent = emailSend.mock.calls[0]![0] as { to: string; from: string; subject: string; text?: string };
    expect(sent.to).toBe("customer@example.com");
    expect(sent.from).toBe("orders@acme.test");
    expect(sent.text).toContain("#1001");

    // Slack got an ops notification carrying the order name.
    expect(slackPost).toHaveBeenCalledTimes(1);
    const posted = slackPost.mock.calls[0]![0] as { text: string };
    expect(posted.text).toContain("#1001");

    expect(result).toEqual({
      orderId: "450789469",
      fulfilled: true,
      itemsAdjusted: 2,
      receiptSent: true,
      alerted: true,
    });
  });

  it("skips the receipt email when the order has no email address", async () => {
    const getOrder = vi.fn(async () => ({ ...order, email: null }));
    const fulfillOrder = vi.fn(async () => ({ fulfillmentId: "f-1", status: "success" }));
    const adjustInventory = vi.fn(async () => ({ available: 5 }));
    const shopifyDeps = fakeShopify({ getOrder, fulfillOrder, adjustInventory });

    const emailSend = vi.fn(async () => ({ id: "email-1", delivered: true }));
    const slackPost = vi.fn(async () => true);

    const steps: OrderOpsSteps = {
      getOrder: (input) => getOrderImpl(fakeCtx(), input, shopifyDeps),
      fulfillOrder: (input) => fulfillOrderImpl(fakeCtx(), input, shopifyDeps),
      updateInventory: (input) => updateInventoryImpl(fakeCtx(), input, shopifyDeps),
      send: (input) => sendImpl(fakeCtx(), input, { email: { send: emailSend } as EmailPort }),
      postMessage: (input) => postMessageImpl(fakeCtx(), input, { slack: { post: slackPost } as SlackPort }),
    };

    const result = await runOrderOps(fakeCtx(), cfg, steps);

    expect(emailSend).not.toHaveBeenCalled();
    expect(result.receiptSent).toBe(false);
    expect(result.alerted).toBe(true);
  });
});
