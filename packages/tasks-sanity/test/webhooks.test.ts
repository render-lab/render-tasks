import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sanityAdapter, verifySanitySignature } from "../src/webhooks/index.js";

function sign(secret: string, timestamp: string, body: string): string {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("base64url");
  return `t=${timestamp},v1=${v1}`;
}

describe("verifySanitySignature", () => {
  const secret = "s3cr3t";
  const ts = "1700000000000";
  const body = '{"_id":"post_1","_type":"post"}';

  it("accepts a valid signature", () => {
    expect(verifySanitySignature(secret, body, sign(secret, ts, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifySanitySignature(secret, body + "x", sign(secret, ts, body))).toBe(false);
  });
  it("rejects the wrong secret", () => {
    expect(verifySanitySignature(secret, body, sign("other", ts, body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifySanitySignature(secret, body, undefined)).toBe(false);
  });
  it("rejects a malformed header", () => {
    expect(verifySanitySignature(secret, body, "not-a-signature")).toBe(false);
  });
});

describe("sanityAdapter", () => {
  const secret = "s3cr3t";
  const ts = "1700000000000";

  it("verifies against sanity-webhook-signature", () => {
    const body = '{"_id":"post_1","_type":"post"}';
    const adapter = sanityAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({
        headers: { "sanity-webhook-signature": sign(secret, ts, body) },
        rawBody: body,
      }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps a payload when the caller supplies routing", () => {
    const adapter = sanityAdapter({
      secret,
      onEvent: ({ payload }) =>
        payload._type === "post"
          ? { task: "content.enrich", args: [{ id: payload._id }] }
          : null,
    });
    expect(
      adapter.map({ headers: {}, body: { _id: "post_1", _type: "post" } }),
    ).toEqual({ task: "content.enrich", args: [{ id: "post_1" }] });
  });

  it("ignores payloads the caller mapping does not handle", () => {
    const adapter = sanityAdapter({
      secret,
      onEvent: ({ payload }) =>
        payload._type === "post" ? { task: "x", args: [] } : null,
    });
    expect(adapter.map({ headers: {}, body: { _type: "author" } })).toBeNull();
    expect(adapter.map({ headers: {}, body: {} })).toBeNull();
  });
});
