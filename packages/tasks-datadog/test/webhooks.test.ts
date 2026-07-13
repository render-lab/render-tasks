import { afterEach, describe, expect, it } from "vitest";
import {
  datadogSharedSecretAdapter,
  verifyDatadogSharedSecret,
} from "../src/webhooks/index.js";

describe("verifyDatadogSharedSecret", () => {
  const secret = "s3cret-high-entropy-value";

  it("accepts the exact configured shared secret value", () => {
    expect(verifyDatadogSharedSecret(secret, secret)).toBe(true);
  });

  it("rejects a missing shared secret (empty expected)", () => {
    expect(verifyDatadogSharedSecret("", secret)).toBe(false);
  });

  it("rejects a missing header value", () => {
    expect(verifyDatadogSharedSecret(secret, undefined)).toBe(false);
  });

  it("rejects a wrong shared secret value", () => {
    expect(verifyDatadogSharedSecret(secret, "wrong-value")).toBe(false);
  });

  it("rejects a prefix of the shared secret (no prefix confusion)", () => {
    expect(verifyDatadogSharedSecret(secret, secret.slice(0, 5))).toBe(false);
  });
});

describe("datadogSharedSecretAdapter", () => {
  const secret = "s3cret-high-entropy-value";

  afterEach(() => {
    delete process.env.DATADOG_WEBHOOK_SECRET;
  });

  it("verifies the shared secret in the default header with an explicit secret", () => {
    const adapter = datadogSharedSecretAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({
        headers: { "x-render-webhook-secret": secret },
        rawBody: "{}",
      }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: "{}" })).toBe(false);
  });

  it("supports a custom header name", () => {
    const adapter = datadogSharedSecretAdapter({
      secret,
      headerName: "X-Datadog-Secret",
      onEvent: () => null,
    });
    expect(
      adapter.verify({ headers: { "x-datadog-secret": secret }, rawBody: "{}" }),
    ).toBe(true);
    expect(
      adapter.verify({
        headers: { "x-render-webhook-secret": secret },
        rawBody: "{}",
      }),
    ).toBe(false);
  });

  it("reads DATADOG_WEBHOOK_SECRET only when verify() runs", () => {
    const adapter = datadogSharedSecretAdapter({ onEvent: () => null });
    // No secret set yet: verify fails closed.
    expect(
      adapter.verify({
        headers: { "x-render-webhook-secret": secret },
        rawBody: "{}",
      }),
    ).toBe(false);
    process.env.DATADOG_WEBHOOK_SECRET = secret;
    expect(
      adapter.verify({
        headers: { "x-render-webhook-secret": secret },
        rawBody: "{}",
      }),
    ).toBe(true);
  });

  it("maps a verified event to a dispatch", () => {
    const adapter = datadogSharedSecretAdapter({
      secret,
      onEvent: ({ payload }) =>
        payload.eventType === "monitor_alert"
          ? { task: "ops.page", args: [{ id: payload.id }] }
          : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: { eventType: "monitor_alert", id: "abc-1" },
      }),
    ).toEqual({ task: "ops.page", args: [{ id: "abc-1" }] });
  });

  it("returns null for an unhandled event type", () => {
    const adapter = datadogSharedSecretAdapter({
      secret,
      onEvent: ({ payload }) =>
        payload.eventType === "monitor_alert"
          ? { task: "ops.page", args: [] }
          : null,
    });
    expect(
      adapter.map({ headers: {}, body: { eventType: "monitor_recovery" } }),
    ).toBeNull();
  });
});
