import { createHmac, timingSafeEqual } from "node:crypto";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import type { VerifyWebhookInput, VerifyWebhookResult } from "./types.js";

/** Constant-time compare of two base64-encoded signatures. */
function signaturesMatch(a: string, expected: string): boolean {
  const bufA = Buffer.from(a, "base64");
  const bufB = Buffer.from(expected, "base64");
  // timingSafeEqual throws on length mismatch; guard first (still constant-time
  // for the equal-length case, which is the only one that can be a real match).
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Raw implementation of resend.verifyWebhook — a pure Svix signature check, no port.
 *
 * Resend signs webhooks with Svix: the signed content is
 * `${svix-id}.${svix-timestamp}.${rawBody}`, HMAC-SHA256'd with the base64-decoded
 * portion of the `whsec_…` secret, base64-encoded. The `svix-signature` header is a
 * space-separated list of `v1,<base64>` entries; the request is authentic if any
 * entry matches (constant-time). Throws on a bad/absent signature so callers can
 * reject the request; on success returns the JSON-parsed event.
 */
export async function verifyWebhookImpl(
  ctx: TaskContext,
  input: VerifyWebhookInput,
): Promise<VerifyWebhookResult> {
  const secret = input.secret ?? process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error(
      "RESEND_WEBHOOK_SECRET required to verify a Resend (Svix) webhook signature.",
    );
  }

  const svixId = input.headers["svix-id"];
  const svixTimestamp = input.headers["svix-timestamp"];
  const svixSignature = input.headers["svix-signature"];
  if (!svixId || !svixTimestamp || !svixSignature) {
    throw new Error(
      "Missing svix-id / svix-timestamp / svix-signature header on Resend webhook.",
    );
  }

  // The HMAC key is the base64-decoded portion after the `whsec_` prefix.
  const secretBytes = Buffer.from(
    secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret,
    "base64",
  );
  const signedContent = `${svixId}.${svixTimestamp}.${input.payload}`;
  const expected = createHmac("sha256", secretBytes)
    .update(signedContent)
    .digest("base64");

  const verified = svixSignature
    .split(" ")
    .filter((part) => part.startsWith("v1,"))
    .map((part) => part.slice("v1,".length))
    .some((sig) => signaturesMatch(sig, expected));
  if (!verified) {
    throw new Error("Invalid Resend webhook signature.");
  }

  const parsed = JSON.parse(input.payload) as {
    type?: unknown;
    data?: { email_id?: unknown; id?: unknown } | null;
  };
  const data = parsed?.data ?? null;
  const resourceId =
    (typeof data?.email_id === "string" && data.email_id) ||
    (typeof data?.id === "string" && data.id) ||
    svixId;
  return {
    id: resourceId,
    type: typeof parsed?.type === "string" ? parsed.type : "",
    verified: true,
    data,
  };
}

/**
 * Verify a Resend (Svix) webhook signature.
 *
 * Pure and deterministic, so it takes no retry (mirrors `resend.template`): a bad
 * signature is a permanent failure, and re-running it would never change the result.
 */
export const verifyWebhook = task(
  { name: "resend.verifyWebhook", retry: { maxRetries: 0, waitDurationMs: 0 } },
  verifyWebhookImpl,
);
