import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

export interface SanityAdapterOptions {
  /** Webhook signing secret. Defaults to env SANITY_WEBHOOK_SECRET. */
  secret?: string;
  /**
   * Map a verified Sanity webhook to a task dispatch, or null to ignore it.
   * `payload` is the (GROQ-projected) body you configured on the webhook — its
   * shape is entirely up to your projection, so routing is caller-defined.
   */
  onEvent: (ctx: { payload: SanityPayload }) => WebhookDispatch | null;
}

export interface SanityPayload {
  /** Common projection fields; the actual shape is defined by your webhook's GROQ. */
  _id?: string;
  _type?: string;
  [key: string]: unknown;
}

/** Parse Sanity's `t=<timestamp>,v1=<hex>` signature header into its parts. */
function parseSignatureHeader(header: string): { t: string; v1: string } | null {
  const parts: Record<string, string> = {};
  for (const segment of header.split(",")) {
    const eq = segment.indexOf("=");
    if (eq === -1) continue;
    parts[segment.slice(0, eq).trim()] = segment.slice(eq + 1).trim();
  }
  if (!parts.t || !parts.v1) return null;
  return { t: parts.t, v1: parts.v1 };
}

/**
 * Verify Sanity's `sanity-webhook-signature` header: HMAC-SHA256(secret,
 * `${t}.${rawBody}`), base64url-encoded, compared in constant time against the
 * `v1` value. Sanity emits the digest as base64url (no padding).
 */
export function verifySanitySignature(
  secret: string,
  rawBody: string,
  signature: string | undefined,
): boolean {
  if (!signature) return false;
  const parsed = parseSignatureHeader(signature);
  if (!parsed) return false;
  const expected = createHmac("sha256", secret)
    .update(`${parsed.t}.${rawBody}`)
    .digest("base64url");
  const a = Buffer.from(parsed.v1);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and the
  // digest length is fixed (not secret).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A Sanity webhook adapter: HMAC-verified, mapped to a task dispatch. */
export function sanityAdapter(options: SanityAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.SANITY_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifySanitySignature(secret, req.rawBody, req.headers["sanity-webhook-signature"]);
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as SanityPayload;
      return onEvent({ payload });
    },
  };
}
