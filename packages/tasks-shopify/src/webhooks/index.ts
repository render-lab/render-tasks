import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface ShopifyAdapterOptions {
  /** Webhook secret. Defaults to env SHOPIFY_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified Shopify event to a task dispatch, or null to ignore it.
   * `topic` is the X-Shopify-Topic header (e.g. "orders/create"); `payload` is the body.
   */
  onEvent: (ctx: { topic: string; payload: ShopifyPayload }) => WebhookDispatch | null;
}

export interface ShopifyPayload {
  id?: number;
  [key: string]: unknown;
}

/**
 * Verify Shopify's `X-Shopify-Hmac-Sha256`: BASE64(HMAC-SHA256(secret, rawBody)),
 * compared in constant time.
 */
export function verifyShopifySignature(
  secret: string,
  rawBody: string,
  hmacHeader: string | undefined,
): boolean {
  if (!hmacHeader) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("base64");
  const a = Buffer.from(hmacHeader);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A Shopify webhook adapter: HMAC-verified, topic-mapped to a task dispatch. */
export function shopifyAdapter(options: ShopifyAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.SHOPIFY_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyShopifySignature(secret, req.rawBody, req.headers["x-shopify-hmac-sha256"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const topic = ctx.headers["x-shopify-topic"] ?? "";
      return onEvent({ topic, payload: (ctx.body ?? {}) as ShopifyPayload });
    },
  };
}
