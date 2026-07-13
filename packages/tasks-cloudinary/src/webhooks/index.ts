import { createHash, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free webhook adapter (ADR-0017): this subpath must not import the
// package root, call task(), construct a Cloudinary client, or read credentials
// at import time. The API secret is read inside verify() only.

/** Cloudinary's default notification replay tolerance: two hours, in seconds. */
const DEFAULT_TOLERANCE_SECONDS = 2 * 60 * 60;

/** The verified JSON body Cloudinary POSTs to a notification URL. */
export interface CloudinaryWebhookPayload {
  notification_type?: string;
  public_id?: string;
  [key: string]: unknown;
}

export interface CloudinaryAdapterOptions {
  /**
   * Cloudinary API secret. Defaults to env CLOUDINARY_API_SECRET, read only
   * inside verify().
   */
  apiSecret?: string;
  /** Replay tolerance in seconds. Defaults to 7200 (two hours). */
  toleranceSeconds?: number;
  /** Injectable clock (ms since epoch) for tests. Defaults to `Date.now`. */
  now?: () => number;
  /**
   * Map a verified Cloudinary notification to a task dispatch, or null to
   * ignore it. `notificationType` is the payload's `notification_type` field.
   */
  onEvent: (ctx: {
    notificationType: string;
    payload: CloudinaryWebhookPayload;
  }) => WebhookDispatch | null;
}

/**
 * Verify Cloudinary's `X-Cld-Signature`: SHA-1 of `rawBody + timestamp +
 * apiSecret`, hex-encoded, compared in constant time over the exact raw body.
 * The `timestamp` is the `X-Cld-Timestamp` header (unix seconds) and must be
 * within `toleranceSeconds` of now (past or future) to reject replays.
 */
export function verifyCloudinarySignature(
  apiSecret: string,
  rawBody: string,
  signature: string | undefined,
  timestamp: string | undefined,
  options: { toleranceSeconds?: number; now?: () => number } = {},
): boolean {
  if (!signature || !timestamp) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;

  const toleranceSeconds = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  const nowMs = (options.now ?? Date.now)();
  if (Math.abs(nowMs / 1000 - ts) > toleranceSeconds) return false;

  const expected = createHash("sha1")
    .update(rawBody + timestamp + apiSecret)
    .digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  // Length check first: timingSafeEqual throws on unequal lengths, and length is
  // not secret (the hex digest length is fixed).
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** A Cloudinary webhook adapter: signature-verified, mapped to a task dispatch. */
export function cloudinaryAdapter(
  options: CloudinaryAdapterOptions,
): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const apiSecret = options.apiSecret ?? process.env.CLOUDINARY_API_SECRET;
      if (!apiSecret) return false;
      return verifyCloudinarySignature(
        apiSecret,
        req.rawBody,
        req.headers["x-cld-signature"],
        req.headers["x-cld-timestamp"],
        { toleranceSeconds: options.toleranceSeconds, now: options.now },
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as CloudinaryWebhookPayload;
      const notificationType = payload.notification_type ?? "";
      return onEvent({ notificationType, payload });
    },
  };
}
