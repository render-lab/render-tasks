import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free (ADR-0017): this subpath must not import the package root,
// call task(), construct an Exa client, or read credentials at import time.
// `EXA_WEBHOOK_SECRET` is read only inside verify(), never here.

/** Default rejection window (seconds) for a webhook timestamp, older or newer. */
const DEFAULT_TOLERANCE_SECONDS = 300;

/** A verified Exa Websets event payload. */
export interface ExaWebhookPayload {
  id: string;
  object: "event";
  type: string;
  data: unknown;
  createdAt?: string;
  [key: string]: unknown;
}

export interface ExaWebsetsAdapterOptions {
  /** Webhook signing secret. Defaults to env EXA_WEBHOOK_SECRET, read in verify(). */
  secret?: string;
  /** Reject a timestamp older or newer than this many seconds. Defaults to 300. */
  toleranceSeconds?: number;
  /** Injectable clock (unix seconds) so time-window tests stay deterministic. */
  nowSeconds?: () => number;
  /**
   * Map a verified Exa Websets event to a task dispatch, or null to ignore it.
   * `type` is the event type (e.g. "webset.idle"); `payload` is the parsed body.
   */
  onEvent: (event: {
    type: string;
    payload: ExaWebhookPayload;
  }) => WebhookDispatch | null;
}

/**
 * Verify Exa Websets' `exa-signature` header. Stripe-style: a comma-separated
 * list of `k=v` pairs carrying a timestamp `t` (unix seconds) and one or more
 * `v1` HMAC signatures. The signed payload is `${t}.${rawBody}`; the expected
 * signature is HMAC-SHA256(secret, signedPayload) hex-encoded. Accepts if ANY
 * provided `v1` matches (compared in constant time) AND the timestamp is within
 * the tolerance window. The pairs are parsed manually — not via
 * `Object.fromEntries`, which would drop repeated `v1` entries.
 */
export function verifyExaSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
  options: { toleranceSeconds?: number; nowSeconds?: () => number } = {},
): boolean {
  if (!signatureHeader) return false;

  let timestamp: string | undefined;
  const signatures: string[] = [];
  for (const part of signatureHeader.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") timestamp = value;
    else if (key === "v1") signatures.push(value);
  }
  if (!timestamp || signatures.length === 0) return false;

  // Reject a malformed or out-of-tolerance timestamp before spending an HMAC.
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const tolerance = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  const now = options.nowSeconds ? options.nowSeconds() : Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > tolerance) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  const b = Buffer.from(expected);
  return signatures.some((sig) => {
    const a = Buffer.from(sig);
    // Length check first: timingSafeEqual throws on unequal lengths, and length
    // is not secret (the hex digest length is fixed).
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  });
}

/** An Exa Websets webhook adapter: HMAC-verified, event-mapped to a dispatch. */
export function exaWebsetsAdapter(options: ExaWebsetsAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.EXA_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyExaSignature(secret, req.rawBody, req.headers["exa-signature"], {
        toleranceSeconds: options.toleranceSeconds,
        nowSeconds: options.nowSeconds,
      });
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as ExaWebhookPayload;
      const type = payload.type ?? "";
      return onEvent({ type, payload });
    },
  };
}
