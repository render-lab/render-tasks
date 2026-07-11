import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sentryAdapter, verifySentrySignature } from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifySentrySignature", () => {
  const secret = "s3cr3t";
  const body = '{"action":"created"}';

  it("accepts a valid signature", () => {
    expect(verifySentrySignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifySentrySignature(secret, body + "x", sign(secret, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifySentrySignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifySentrySignature(secret, body, undefined)).toBe(false);
  });
});

describe("sentryAdapter", () => {
  const secret = "s3cr3t";

  it("verifies with the provided secret against sentry-hook-signature", () => {
    const body = '{"action":"created"}';
    const adapter = sentryAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "sentry-hook-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps an issue.created event when the caller supplies routing", () => {
    const adapter = sentryAdapter({
      secret,
      onEvent: ({ resource, action, payload }) =>
        resource === "issue" && action === "created"
          ? { task: "triage.runTriage", args: [{ issue: payload.data }] }
          : null,
    });
    expect(
      adapter.map({
        headers: { "sentry-hook-resource": "issue" },
        body: { action: "created", data: { id: "42" } },
      }),
    ).toEqual({ task: "triage.runTriage", args: [{ issue: { id: "42" } }] });
  });

  it("ignores events the caller mapping does not handle", () => {
    const adapter = sentryAdapter({
      secret,
      onEvent: ({ resource, action }) =>
        resource === "issue" && action === "created" ? { task: "notify", args: [] } : null,
    });
    expect(
      adapter.map({
        headers: { "sentry-hook-resource": "issue" },
        body: { action: "resolved" },
      }),
    ).toBeNull();
    expect(adapter.map({ headers: { "sentry-hook-resource": "error" }, body: {} })).toBeNull();
  });

  it("honors a custom onEvent", () => {
    const adapter = sentryAdapter({
      secret,
      onEvent: ({ resource }) => (resource === "comment" ? { task: "notify", args: [] } : null),
    });
    expect(
      adapter.map({ headers: { "sentry-hook-resource": "comment" }, body: { action: "created" } }),
    ).toEqual({ task: "notify", args: [] });
  });
});
