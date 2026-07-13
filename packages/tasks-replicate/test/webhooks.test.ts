import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  replicateAdapter,
  verifyReplicateSignature,
} from "../src/webhooks/index.js";

// Standard Webhooks fixtures. The secret is `whsec_<base64 key>`; the signed
// content is `${id}.${timestamp}.${rawBody}`; the signature header carries
// space-delimited `v1,<base64>` entries.
const rawKey = "supersecretkeymaterial";
const secret = "whsec_" + Buffer.from(rawKey).toString("base64");
const id = "msg_2K8h";
const body = '{"id":"pred_1","status":"succeeded"}';
const NOW_MS = 1_700_000_000_000;
const nowSeconds = Math.floor(NOW_MS / 1000);
const now = () => NOW_MS;

function sign(msgId: string, timestamp: number, rawBody: string, key = rawKey): string {
  const mac = createHmac("sha256", Buffer.from(key, "base64"))
    .update(`${msgId}.${timestamp}.${rawBody}`)
    .digest("base64");
  return `v1,${mac}`;
}

// The signing key inside the secret is the base64 payload after `whsec_`.
const signingKey = secret.slice("whsec_".length);

function headers(timestamp = nowSeconds, sig?: string) {
  return {
    id,
    timestamp: String(timestamp),
    signature: sig ?? sign(id, timestamp, body, signingKey),
  };
}

describe("verifyReplicateSignature", () => {
  it("accepts a valid signature over id.timestamp.rawBody", () => {
    expect(verifyReplicateSignature(secret, body, headers(), { now })).toBe(true);
  });

  it("accepts when any one of several space-delimited signatures matches", () => {
    const good = sign(id, nowSeconds, body, signingKey);
    const combined = `v1,AAAA ${good} v1,BBBB`;
    expect(
      verifyReplicateSignature(secret, body, headers(nowSeconds, combined), { now }),
    ).toBe(true);
  });

  it("rejects a tampered body", () => {
    expect(
      verifyReplicateSignature(secret, body + "x", headers(), { now }),
    ).toBe(false);
  });

  it("rejects a signature made with the wrong secret", () => {
    const wrongKey = Buffer.from("different").toString("base64");
    const sig = sign(id, nowSeconds, body, wrongKey);
    expect(
      verifyReplicateSignature(secret, body, headers(nowSeconds, sig), { now }),
    ).toBe(false);
  });

  it("rejects missing headers", () => {
    expect(
      verifyReplicateSignature(secret, body, { id: undefined, timestamp: String(nowSeconds), signature: sign(id, nowSeconds, body, signingKey) }, { now }),
    ).toBe(false);
    expect(
      verifyReplicateSignature(secret, body, { id, timestamp: undefined, signature: sign(id, nowSeconds, body, signingKey) }, { now }),
    ).toBe(false);
    expect(
      verifyReplicateSignature(secret, body, { id, timestamp: String(nowSeconds), signature: undefined }, { now }),
    ).toBe(false);
  });

  it("rejects a timestamp outside the five-minute replay window", () => {
    const stale = nowSeconds - 301;
    expect(
      verifyReplicateSignature(secret, body, headers(stale), { now }),
    ).toBe(false);
    const future = nowSeconds + 301;
    expect(
      verifyReplicateSignature(secret, body, headers(future), { now }),
    ).toBe(false);
  });

  it("accepts a timestamp at the edge of tolerance", () => {
    expect(
      verifyReplicateSignature(secret, body, headers(nowSeconds - 300), { now }),
    ).toBe(true);
  });

  it("rejects a malformed v1 entry length without throwing", () => {
    expect(
      verifyReplicateSignature(secret, body, headers(nowSeconds, "v1,short"), { now }),
    ).toBe(false);
  });
});

describe("replicateAdapter", () => {
  afterEach(() => {
    delete process.env.REPLICATE_WEBHOOK_SIGNING_SECRET;
  });

  const req = (extra: Record<string, string> = {}) => ({
    headers: {
      "webhook-id": id,
      "webhook-timestamp": String(nowSeconds),
      "webhook-signature": sign(id, nowSeconds, body, signingKey),
      ...extra,
    },
    rawBody: body,
  });

  it("verifies against the Standard Webhooks headers with an explicit secret", () => {
    const adapter = replicateAdapter({ secret, now, onEvent: () => null });
    expect(adapter.verify(req())).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("reads REPLICATE_WEBHOOK_SIGNING_SECRET only when verify() runs", () => {
    const adapter = replicateAdapter({ now, onEvent: () => null });
    expect(adapter.verify(req())).toBe(false);
    process.env.REPLICATE_WEBHOOK_SIGNING_SECRET = secret;
    expect(adapter.verify(req())).toBe(true);
  });

  it("maps a verified event exposing the stable webhook id for dedup", () => {
    const adapter = replicateAdapter({
      secret,
      now,
      onEvent: ({ webhookId, payload }) => ({
        task: "media.handle",
        args: [{ webhookId, predictionId: payload.id, status: payload.status }],
      }),
    });
    const dispatch = adapter.map({
      headers: { "webhook-id": id },
      body: { id: "pred_1", status: "succeeded" },
    });
    expect(dispatch).toEqual({
      task: "media.handle",
      args: [{ webhookId: id, predictionId: "pred_1", status: "succeeded" }],
    });
  });

  it("lets onEvent drop an event by returning null", () => {
    const adapter = replicateAdapter({ secret, now, onEvent: () => null });
    expect(adapter.map({ headers: { "webhook-id": id }, body: { id: "pred_1" } })).toBeNull();
  });
});
