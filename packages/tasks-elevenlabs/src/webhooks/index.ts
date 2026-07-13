import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free webhook adapter (ADR-0017): this subpath must not import the
// package root, call task(), construct an ElevenLabsClient, or read credentials
// at import time. The secret is read inside verify() only.

/** The verified JSON body ElevenLabs POSTs. `type` names the event (e.g. "dubbing.completed"). */
export interface ElevenLabsWebhookPayload {
  type?: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ElevenLabsAdapterOptions {
  /** Webhook signing secret. Defaults to env ELEVENLABS_WEBHOOK_SECRET, read only in verify(). */
  secret?: string;
  /** Max clock skew, in seconds, between the signed timestamp and now. Default 1800. */
  toleranceSeconds?: number;
  /** Injected clock (epoch milliseconds) for deterministic tolerance checks. Default Date.now. */
  now?: () => number;
  /**
   * Map a verified ElevenLabs event to a task dispatch, or null to ignore it.
   * `type` is `payload.type ?? ""`; `payload` is the parsed event body.
   */
  onEvent(ctx: {
    type: string;
    payload: ElevenLabsWebhookPayload;
  }): WebhookDispatch | null;
}

/** Default replay tolerance: reject signatures whose timestamp is >30 min from now. */
export const DEFAULT_TOLERANCE_SECONDS = 1_800;

/**
 * Verify ElevenLabs' `ElevenLabs-Signature` header. The header is a
 * comma-separated list of `k=v` pairs carrying a unix-seconds timestamp `t` and
 * a `v0` HMAC signature. The signed payload is `${t}.${rawBody}`; the expected
 * signature is HMAC-SHA256(secret, signedPayload) hex-encoded, compared in
 * constant time. Also rejects a timestamp outside `toleranceSeconds` of `now`
 * (past or future) so a captured request cannot be replayed indefinitely.
 */
export function verifyElevenLabsSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
  options: { toleranceSeconds?: number; now?: () => number } = {},
): boolean {
  if (!signatureHeader) return false;

  let timestamp: string | undefined;
  let signature: string | undefined;
  for (const part of signatureHeader.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") timestamp = value;
    else if (key === "v0") signature = value;
  }
  if (!timestamp || !signature) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;

  const tolerance = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  const nowSeconds = (options.now ?? Date.now)() / 1000;
  if (Math.abs(nowSeconds - ts) > tolerance) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the hex digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** An ElevenLabs webhook adapter: HMAC-verified, event-mapped to a task dispatch. */
export function elevenLabsAdapter(
  options: ElevenLabsAdapterOptions,
): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.ELEVENLABS_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyElevenLabsSignature(
        secret,
        req.rawBody,
        req.headers["elevenlabs-signature"],
        { toleranceSeconds: options.toleranceSeconds, now: options.now },
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as ElevenLabsWebhookPayload;
      const type = payload.type ?? "";
      return onEvent({ type, payload });
    },
  };
}
