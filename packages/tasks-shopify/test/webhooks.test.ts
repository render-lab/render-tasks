import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { shopifyAdapter, verifyShopifySignature } from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("base64");
}

describe("verifyShopifySignature", () => {
  const secret = "s3cr3t";
  const body = '{"id":1234}';

  it("accepts a valid signature", () => {
    expect(verifyShopifySignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyShopifySignature(secret, body + "x", sign(secret, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifyShopifySignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifyShopifySignature(secret, body, undefined)).toBe(false);
  });
});

describe("shopifyAdapter", () => {
  const secret = "s3cr3t";

  it("verifies with the provided secret against x-shopify-hmac-sha256", () => {
    const body = '{"id":1234}';
    const adapter = shopifyAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "x-shopify-hmac-sha256": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps an orders/create topic when the caller supplies routing", () => {
    const adapter = shopifyAdapter({
      secret,
      onEvent: ({ topic, payload }) =>
        topic === "orders/create" && typeof payload.id === "number"
          ? { task: "fulfillment.run", args: [{ orderId: payload.id }] }
          : null,
    });
    expect(
      adapter.map({
        headers: { "x-shopify-topic": "orders/create" },
        body: { id: 1234 },
      }),
    ).toEqual({ task: "fulfillment.run", args: [{ orderId: 1234 }] });
  });

  it("ignores topics the caller mapping does not handle", () => {
    const adapter = shopifyAdapter({
      secret,
      onEvent: ({ topic }) =>
        topic === "orders/create" ? { task: "notify", args: [] } : null,
    });
    expect(
      adapter.map({
        headers: { "x-shopify-topic": "orders/cancelled" },
        body: { id: 1234 },
      }),
    ).toBeNull();
    expect(adapter.map({ headers: { "x-shopify-topic": "products/update" }, body: {} })).toBeNull();
  });

  it("honors a custom onEvent", () => {
    const adapter = shopifyAdapter({
      secret,
      onEvent: ({ topic }) => (topic === "app/uninstalled" ? { task: "notify", args: [] } : null),
    });
    expect(
      adapter.map({ headers: { "x-shopify-topic": "app/uninstalled" }, body: {} }),
    ).toEqual({ task: "notify", args: [] });
  });
});
