/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface OrderOpsInput {
  /** Shopify order id to process (required — passed per run or via ORDER_ID). */
  orderId?: string;
  /** Carrier tracking number to attach to the fulfillment. */
  trackingNumber?: string;
  /** Verified sender address for the receipt email. */
  fromEmail?: string;
  /** Inventory location to adjust stock against. */
  locationId?: string;
  /** Slack channel label (informational for incoming webhooks). */
  slackChannel?: string;
}

export interface OrderOpsConfig {
  orderId: string;
  trackingNumber?: string;
  fromEmail: string;
  locationId: string;
  slackChannel: string;
}

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * `orderId`, `fromEmail`, and `locationId` are required — a fulfillment run has
 * nothing to do without an order, a sender for the receipt, and a location to
 * decrement stock against. Each throws a clear, named error when missing.
 */
export function loadConfig(
  input: OrderOpsInput = {},
  env: NodeJS.ProcessEnv = process.env,
): OrderOpsConfig {
  const orderId = input.orderId ?? env.ORDER_ID;
  if (!orderId) {
    throw new Error(
      "No order configured. Set ORDER_ID or pass { orderId } to orderOps.run.",
    );
  }

  const fromEmail = input.fromEmail ?? env.ORDER_FROM_EMAIL;
  if (!fromEmail) {
    throw new Error(
      "No sender configured for the receipt email. Set ORDER_FROM_EMAIL or " +
        "pass { fromEmail } to orderOps.run.",
    );
  }

  const locationId = input.locationId ?? env.SHOPIFY_LOCATION_ID;
  if (!locationId) {
    throw new Error(
      "No inventory location configured. Set SHOPIFY_LOCATION_ID or pass " +
        "{ locationId } to orderOps.run.",
    );
  }

  return {
    orderId,
    trackingNumber: input.trackingNumber ?? env.ORDER_TRACKING_NUMBER,
    fromEmail,
    locationId,
    slackChannel: input.slackChannel ?? env.SLACK_CHANNEL ?? "#ops",
  };
}
