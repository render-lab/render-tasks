import { timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface StrapiAdapterOptions {
  /** Shared secret expected in the header. Defaults to env STRAPI_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Header carrying the shared secret. Strapi lets you configure arbitrary
   * webhook headers; the default matches an `Authorization: Bearer <secret>`
   * header. Compared case-insensitively by header name.
   */
  header?: string;
  /** Whether to expect a `Bearer ` prefix on the header value (default true for `authorization`). */
  bearer?: boolean;
  /**
   * Map a verified Strapi event to a task dispatch, or null to ignore it.
   * `event` is Strapi's event name (e.g. "entry.publish"); `payload` is the body.
   */
  onEvent: (ctx: { event: string; payload: StrapiPayload }) => WebhookDispatch | null;
}

export interface StrapiPayload {
  event?: string;
  model?: string;
  entry?: unknown;
  [key: string]: unknown;
}

/** Constant-time string comparison that tolerates unequal lengths. */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Strapi does not sign webhooks with an HMAC — instead you configure a static
 * header (commonly `Authorization`) on the webhook. This adapter verifies that
 * shared secret in constant time.
 */
export function strapiAdapter(options: StrapiAdapterOptions): WebhookAdapter {
  const headerName = (options.header ?? "authorization").toLowerCase();
  const expectBearer = options.bearer ?? headerName === "authorization";
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.STRAPI_WEBHOOK_SECRET;
      if (!secret) return false;
      const raw = req.headers[headerName];
      if (!raw) return false;
      const value = expectBearer ? raw.replace(/^Bearer\s+/i, "") : raw;
      return safeEqual(value, secret);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as StrapiPayload;
      const event = payload.event ?? "";
      return onEvent({ event, payload });
    },
  };
}
