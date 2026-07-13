import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  WebhookAdapter,
  WebhookContext,
  WebhookDispatch,
  WebhookRequest,
} from "@render-lab/triggers";

// Registration-free webhook adapter (ADR-0017): this subpath must not import the
// package root, call task(), construct a Replicate client, or read credentials
// at import time. The signing secret is read inside verify() only.
//
// Replicate signs webhooks with the Standard Webhooks scheme
// (https://www.standardwebhooks.com). Three headers travel with each request:
//   webhook-id         a stable per-message id (use it to deduplicate replays)
//   webhook-timestamp  the unix seconds the message was sent (replay window)
//   webhook-signature  space-delimited list of `v1,<base64>` signatures
// The signed content is `${webhook-id}.${webhook-timestamp}.${rawBody}`, HMAC
// -SHA256'd with the secret key. The secret is `whsec_<base64 key>`; the bytes
// after `whsec_` are base64-decoded to the HMAC key.

/** The verified JSON body Replicate POSTs — a prediction/training event. */
export interface ReplicateWebhookPayload {
  id?: string;
  status?: string;
  [key: string]: unknown;
}

export interface ReplicateAdapterOptions {
  /**
   * Webhook signing secret (`whsec_...`). Defaults to env
   * REPLICATE_WEBHOOK_SIGNING_SECRET, read only inside verify().
   */
  secret?: string;
  /** Replay tolerance in seconds. Defaults to 300 (five minutes). */
  toleranceSeconds?: number;
  /** Injected clock for testing; defaults to Date.now. */
  now?: () => number;
  /**
   * Map a verified Replicate event to a task dispatch, or null to ignore it.
   * `webhookId` is the stable `webhook-id` header — dedupe replays on it.
   */
  onEvent: (ctx: {
    webhookId: string;
    payload: ReplicateWebhookPayload;
  }) => WebhookDispatch | null;
}

const DEFAULT_TOLERANCE_SECONDS = 300;

/** Decode the HMAC key from a `whsec_<base64>` secret, or use it verbatim. */
function secretKey(secret: string): Buffer {
  const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  return Buffer.from(raw, "base64");
}

function constantTimeEquals(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  // Length check first: timingSafeEqual throws on unequal lengths, and the
  // base64 signature length is not secret.
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Verify a Standard Webhooks signature over the raw body. Accepts if ANY
 * space-delimited `v1,<base64>` entry matches HMAC-SHA256(key,
 * `${id}.${timestamp}.${rawBody}`), compared in constant time, and the
 * timestamp is within `toleranceSeconds` of `now`.
 */
export function verifyReplicateSignature(
  secret: string,
  rawBody: string,
  headers: {
    id: string | undefined;
    timestamp: string | undefined;
    signature: string | undefined;
  },
  options: { toleranceSeconds?: number; now?: () => number } = {},
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;

  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  const nowSeconds = Math.floor((options.now?.() ?? Date.now()) / 1000);
  const tolerance = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - ts) > tolerance) return false;

  const expected = createHmac("sha256", secretKey(secret))
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest("base64");

  return signature.split(" ").some((entry) => {
    const comma = entry.indexOf(",");
    if (comma === -1) return false;
    const version = entry.slice(0, comma);
    const value = entry.slice(comma + 1);
    if (version !== "v1") return false;
    return constantTimeEquals(value, expected);
  });
}

/** A Replicate webhook adapter: Standard-Webhooks-verified, mapped to a dispatch. */
export function replicateAdapter(options: ReplicateAdapterOptions): WebhookAdapter {
  const onEvent = options.onEvent;
  return {
    verify(req: WebhookRequest): boolean {
      const secret = options.secret ?? process.env.REPLICATE_WEBHOOK_SIGNING_SECRET;
      if (!secret) return false;
      return verifyReplicateSignature(
        secret,
        req.rawBody,
        {
          id: req.headers["webhook-id"],
          timestamp: req.headers["webhook-timestamp"],
          signature: req.headers["webhook-signature"],
        },
        { toleranceSeconds: options.toleranceSeconds, now: options.now },
      );
    },
    map(ctx: WebhookContext): WebhookDispatch | null {
      const payload = (ctx.body ?? {}) as ReplicateWebhookPayload;
      const webhookId = ctx.headers["webhook-id"] ?? "";
      return onEvent({ webhookId, payload });
    },
  };
}
