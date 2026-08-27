import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  getOrder,
  fulfillOrder,
  updateInventory,
  type Order,
  type FulfillResult,
  type GetOrderInput,
  type FulfillOrderInput,
  type UpdateInventoryInput,
  type UpdateInventoryResult,
} from "@render-lab/tasks-shopify";
import { send, type SendInput, type SendResult } from "@render-lab/tasks-resend";
import {
  postMessage,
  type PostMessageInput,
  type PostMessageResult,
} from "@render-lab/tasks-slack";
import { loadConfig, type OrderOpsConfig, type OrderOpsInput } from "./config.js";

export interface OrderOpsResult {
  orderId: string;
  /** true when a fulfillment was created for the order. */
  fulfilled: boolean;
  /** Number of line items whose inventory was decremented. */
  itemsAdjusted: number;
  /** true when the receipt email was handed to the provider. */
  receiptSent: boolean;
  /** true when the ops notification was delivered to Slack. */
  alerted: boolean;
}

/**
 * The task callables the pipeline composes. Production wires the wrapped
 * `@render-lab/tasks-*` tasks (`defaultSteps`); tests wire the raw `*Impl`s with
 * faked ports, so the composition is exercised without network or secrets.
 */
export interface OrderOpsSteps {
  getOrder(input: GetOrderInput): Order | Promise<Order>;
  fulfillOrder(input: FulfillOrderInput): FulfillResult | Promise<FulfillResult>;
  updateInventory(
    input: UpdateInventoryInput,
  ): UpdateInventoryResult | Promise<UpdateInventoryResult>;
  send(input: SendInput): SendResult | Promise<SendResult>;
  postMessage(
    input: PostMessageInput,
  ): PostMessageResult | Promise<PostMessageResult>;
}

/**
 * Real steps: each is a durable chained run with that package's retry policy.
 * A factory, not a constant: a wrapped task is a definition in SDK 1.0, so it is
 * dispatched with ctx.run rather than called.
 */
export const defaultSteps = (ctx: TaskContext): OrderOpsSteps => ({
  getOrder: (input) => ctx.run(getOrder, input),
  fulfillOrder: (input) => ctx.run(fulfillOrder, input),
  updateInventory: (input) => ctx.run(updateInventory, input),
  send: (input) => ctx.run(send, input),
  postMessage: (input) => ctx.run(postMessage, input),
});

/** Build the plain-text receipt body from the order and its fulfillment. */
export function buildReceipt(order: Order, fulfillment: FulfillResult): string {
  const lines = order.lineItems.map(
    (item) => `  - ${item.quantity} x ${item.title}${item.sku ? ` (${item.sku})` : ""}`,
  );
  const tracking = fulfillment.status
    ? `Fulfillment: ${fulfillment.status} (id ${fulfillment.fulfillmentId})`
    : "Fulfillment: pending";
  return [
    `Thanks for your order ${order.name}!`,
    "",
    "Items:",
    ...lines,
    "",
    `Total: ${order.totalPrice} ${order.currency}`,
    tracking,
  ].join("\n");
}

/**
 * Order-ops pipeline: fulfill a paid order, decrement stock per line item, email
 * the customer a receipt, and post an ops notification to Slack. Pure of the SDK
 * registry so it can be unit-tested with injected steps.
 */
export async function runOrderOps(
  ctx: TaskContext,
  cfg: OrderOpsConfig,
  steps: OrderOpsSteps = defaultSteps(ctx),
): Promise<OrderOpsResult> {
  // 1) Load the order (with line items).
  const order = await steps.getOrder({ orderId: cfg.orderId });

  // 2) Fulfill it, attaching the tracking number when provided.
  const fulfillment = await steps.fulfillOrder({
    orderId: cfg.orderId,
    trackingNumber: cfg.trackingNumber,
  });

  // 3) Fan-out: decrement inventory for each line item — one chained run each.
  //    (POC: the line-item id stands in for the variant's inventory_item_id.)
  const adjustments = await Promise.all(
    order.lineItems.map((item) =>
      steps.updateInventory({
        inventoryItemId: item.id,
        locationId: cfg.locationId,
        delta: -item.quantity,
      }),
    ),
  );

  // 4) Email the customer a receipt (only when the order has an address).
  const receipt = buildReceipt(order, fulfillment);
  let receiptSent = false;
  if (order.email) {
    const { delivered } = await steps.send({
      to: order.email,
      from: cfg.fromEmail,
      subject: `Your order ${order.name} is on its way`,
      text: receipt,
    });
    receiptSent = delivered;
  }

  // 5) Post an ops notification carrying the order name + fulfillment status.
  const { delivered: alerted } = await steps.postMessage({
    text: `Order ${order.name} fulfilled (${fulfillment.status || "pending"})`,
    title: "Order ops",
    context: [
      `Order: ${order.name}`,
      `Items adjusted: ${adjustments.length}`,
      `Receipt: ${receiptSent ? "sent" : "skipped"}`,
    ],
    markdown: receipt,
    channel: cfg.slackChannel,
  });

  return {
    orderId: cfg.orderId,
    fulfilled: Boolean(fulfillment.status),
    itemsAdjusted: adjustments.length,
    receiptSent,
    alerted,
  };
}

/**
 * orderOps.run — the demo workflow. Composes shopify + email + slack task
 * packages; every `await` on a step is a durable chained run on its own
 * instance, with that package's retry policy, visible in the dashboard.
 */
export const run = task(
  { name: "orderOps.run" },
  async function run(ctx: TaskContext, input: OrderOpsInput = {}): Promise<OrderOpsResult> {
    return runOrderOps(ctx, loadConfig(input));
  },
);
