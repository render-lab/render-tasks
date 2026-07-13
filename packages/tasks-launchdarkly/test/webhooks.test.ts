import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  launchDarklyAdapter,
  verifyLaunchDarklySignature,
} from "../src/webhooks/index.js";

/** LaunchDarkly signs the exact raw body: hex HMAC-SHA256, no algorithm prefix. */
function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifyLaunchDarklySignature", () => {
  const secret = "ld_secret";
  const body = '{"_id":"aud-1","kind":"flag","name":"Release X"}';

  it("accepts a correct lowercase hex digest over the exact raw body", () => {
    expect(verifyLaunchDarklySignature(secret, body, sign(secret, body))).toBe(true);
  });

  it("accepts a correct uppercase hex digest", () => {
    expect(
      verifyLaunchDarklySignature(secret, body, sign(secret, body).toUpperCase()),
    ).toBe(true);
  });

  it("rejects a digest made with the wrong secret", () => {
    expect(verifyLaunchDarklySignature(secret, body, sign("other", body))).toBe(false);
  });

  it("rejects a tampered body", () => {
    expect(verifyLaunchDarklySignature(secret, body, sign(secret, body + "x"))).toBe(
      false,
    );
  });

  it("rejects a malformed (wrong-length) signature without throwing", () => {
    expect(verifyLaunchDarklySignature(secret, body, "abc123")).toBe(false);
  });

  it("rejects a missing signature", () => {
    expect(verifyLaunchDarklySignature(secret, body, undefined)).toBe(false);
  });
});

describe("launchDarklyAdapter", () => {
  const secret = "ld_secret";
  const body = '{"_id":"aud-1","kind":"flag","name":"Release X"}';

  afterEach(() => {
    delete process.env.LAUNCHDARKLY_WEBHOOK_SECRET;
  });

  it("verifies against the X-LD-Signature header with an explicit secret", () => {
    const adapter = launchDarklyAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "x-ld-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("reads LAUNCHDARKLY_WEBHOOK_SECRET only when verify() runs", () => {
    const adapter = launchDarklyAdapter({ onEvent: () => null });
    // No secret set yet: verify fails closed.
    expect(
      adapter.verify({ headers: { "x-ld-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(false);
    process.env.LAUNCHDARKLY_WEBHOOK_SECRET = secret;
    expect(
      adapter.verify({ headers: { "x-ld-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
  });

  it("maps a verified payload exposing _id, kind, and name to onEvent", () => {
    const adapter = launchDarklyAdapter({
      secret,
      onEvent: ({ payload }) => ({
        task: "release.handle",
        args: [{ id: payload._id, kind: payload.kind, name: payload.name }],
      }),
    });
    expect(
      adapter.map({
        headers: {},
        body: { _id: "aud-1", kind: "flag", name: "Release X" },
      }),
    ).toEqual({
      task: "release.handle",
      args: [{ id: "aud-1", kind: "flag", name: "Release X" }],
    });
  });

  it("drops an ignored event when onEvent returns null", () => {
    const adapter = launchDarklyAdapter({ secret, onEvent: () => null });
    expect(adapter.map({ headers: {}, body: { _id: "aud-1", kind: "flag" } })).toBeNull();
  });
});
