import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free webhook adapter (ADR-0017): this subpath imports only
// node:crypto, the @render-lab/triggers types, and local types. It must not
// import the package root, call task(), construct a WorkOS client, or read a
// credential at import time. WORKOS_WEBHOOK_SECRET is read inside verify() only.

/** The verified JSON body WorkOS POSTs. `event` is the event type string. */
export interface WorkOSWebhookPayload {
  id?: string;
  event?: string;
  data?: unknown;
  created_at?: string;
  [key: string]: unknown;
}

export interface WorkOSAdapterOptions {
  /** Endpoint signing secret. Defaults to env WORKOS_WEBHOOK_SECRET, read only in verify(). */
  secret?: string;
  /** Absolute timestamp tolerance in ms. Defaults to 180_000 (3 minutes). */
  toleranceMs?: number;
  /** Clock injection point for tests. Defaults to Date.now. */
  now?: () => number;
  /**
   * Map a verified WorkOS event to a task dispatch, or null to ignore it.
   * `event` is the event type (e.g. "dsync.user.created"); `payload` is the
   * parsed event body.
   */
  onEvent: (ctx: {
    event: string;
    payload: WorkOSWebhookPayload;
  }) => WebhookDispatch | null;
}

const DEFAULT_TOLERANCE_MS = 180_000;

/**
 * Verify WorkOS's `WorkOS-Signature` header, a comma-separated list of `k=v`
 * pairs carrying a millisecond timestamp `t` and one or more `v1` HMAC-SHA256
 * signatures. The signed payload is `${t}.${rawBody}`; the expected signature is
 * HMAC-SHA256(secret, signedPayload) hex-encoded. Accepts only if the signed
 * timestamp is within `toleranceMs` of now (absolute, past or future) AND some
 * provided `v1` matches in constant time. Unlike a bare-HMAC scheme, the signed
 * timestamp lets this adapter reject stale replays outside the window.
 */
export function verifyWorkOSSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | undefined,
  nowMs: number = Date.now(),
  toleranceMs: number = DEFAULT_TOLERANCE_MS,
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

  const issuedAt = Number(timestamp);
  if (!Number.isFinite(issuedAt)) return false;
  if (Math.abs(nowMs - issuedAt) > toleranceMs) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");
  const b = Buffer.from(expected);
  return signatures.some((sig) => {
    const a = Buffer.from(sig);
    // Length check first: timingSafeEqual throws on unequal lengths, and the
    // hex digest length is fixed and not secret.
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  });
}

/**
 * A WorkOS webhook adapter: timestamp-checked HMAC verification, event-mapped to
 * a task dispatch. Reads WORKOS_WEBHOOK_SECRET lazily inside verify().
 */
export function workOSAdapter(options: WorkOSAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  const toleranceMs = options.toleranceMs ?? DEFAULT_TOLERANCE_MS;
  const now = options.now ?? Date.now;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.WORKOS_WEBHOOK_SECRET;
      if (!secret) return false;
      return verifyWorkOSSignature(
        secret,
        req.rawBody,
        req.headers["workos-signature"],
        now(),
        toleranceMs,
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as WorkOSWebhookPayload;
      const event = payload.event ?? "";
      return onEvent({ event, payload });
    },
  };
}
