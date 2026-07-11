import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface SentryAdapterOptions {
  /** Webhook client secret. Defaults to env SENTRY_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified Sentry event to a task dispatch, or null to ignore it.
   * `resource` is the `sentry-hook-resource` header (e.g. "issue"); `action` is
   * `payload.action` (e.g. "created"); `payload` is the body.
   */
  onEvent: (ctx: {
    resource: string;
    action: string;
    payload: SentryPayload;
  }) => WebhookDispatch | null;
}

export interface SentryPayload {
  action?: string;
  data?: unknown;
  [key: string]: unknown;
}

/**
 * Verify Sentry's `sentry-hook-signature`: HMAC-SHA256(clientSecret, rawBody)
 * as hex, compared in constant time.
 */
export function verifySentrySignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A Sentry webhook adapter: HMAC-verified, event-mapped to a task dispatch. */
export function sentryAdapter(options: SentryAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.SENTRY_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifySentrySignature(secret, req.rawBody, req.headers["sentry-hook-signature"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const resource = ctx.headers["sentry-hook-resource"] ?? "";
      const payload = (ctx.body ?? {}) as SentryPayload;
      return onEvent({ resource, action: payload.action ?? "", payload });
    },
  };
}
