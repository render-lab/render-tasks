import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { stripeAdapter, verifyStripeSignature } from "../src/webhooks/index.js";

function sign(secret: string, t: string, body: string): string {
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

describe("verifyStripeSignature", () => {
  const secret = "whsec_test";
  const t = "1610000000";
  const body = '{"type":"payment_intent.succeeded"}';

  it("accepts a valid signature", () => {
    expect(verifyStripeSignature(secret, body, sign(secret, t, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyStripeSignature(secret, body + "x", sign(secret, t, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifyStripeSignature(secret, body, sign("other", t, body))).toBe(false);
  });
  it("rejects a missing header", () => {
    expect(verifyStripeSignature(secret, body, undefined)).toBe(false);
  });
  it("accepts when any v1 in the header matches", () => {
    const good = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    const header = `t=${t},v1=deadbeef,v1=${good}`;
    expect(verifyStripeSignature(secret, body, header)).toBe(true);
  });
  it("rejects a header with no t", () => {
    const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    expect(verifyStripeSignature(secret, body, `v1=${v1}`)).toBe(false);
  });
});

describe("stripeAdapter", () => {
  const secret = "whsec_test";

  it("verifies with the provided secret against stripe-signature", () => {
    const t = "1610000000";
    const body = '{"type":"payment_intent.succeeded"}';
    const adapter = stripeAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "stripe-signature": sign(secret, t, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps a payment_intent.succeeded event when the caller supplies routing", () => {
    const adapter = stripeAdapter({
      secret,
      onEvent: ({ type, payload }) =>
        type === "payment_intent.succeeded"
          ? { task: "billing.fulfill", args: [{ event: payload.type }] }
          : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: { type: "payment_intent.succeeded", data: { object: { id: "pi_123" } } },
      }),
    ).toEqual({ task: "billing.fulfill", args: [{ event: "payment_intent.succeeded" }] });
  });

  it("returns null for an unhandled event type", () => {
    const adapter = stripeAdapter({
      secret,
      onEvent: ({ type }) =>
        type === "payment_intent.succeeded" ? { task: "billing.fulfill", args: [] } : null,
    });
    expect(
      adapter.map({ headers: {}, body: { type: "customer.created" } }),
    ).toBeNull();
  });
});
