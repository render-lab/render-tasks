import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { intercomAdapter, verifyIntercomSignature } from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return "sha1=" + createHmac("sha1", secret).update(body).digest("hex");
}

describe("verifyIntercomSignature", () => {
  const secret = "s3cr3t";
  const body = '{"topic":"conversation.user.created"}';

  it("accepts a valid signature", () => {
    expect(verifyIntercomSignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyIntercomSignature(secret, body + "x", sign(secret, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifyIntercomSignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifyIntercomSignature(secret, body, undefined)).toBe(false);
  });
});

describe("intercomAdapter", () => {
  const secret = "s3cr3t";

  it("verifies with the provided secret against x-hub-signature", () => {
    const body = '{"topic":"conversation.user.created"}';
    const adapter = intercomAdapter({ secret, onEvent: () => null });
    expect(adapter.verify({ headers: { "x-hub-signature": sign(secret, body) }, rawBody: body })).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps a conversation.user.created topic when the caller supplies routing", () => {
    const adapter = intercomAdapter({
      secret,
      onEvent: ({ topic, payload }) =>
        topic === "conversation.user.created"
          ? { task: "support.triage", args: [{ item: payload.data?.item }] }
          : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: {
          topic: "conversation.user.created",
          data: { item: { id: "42" } },
        },
      }),
    ).toEqual({ task: "support.triage", args: [{ item: { id: "42" } }] });
  });

  it("ignores topics the caller mapping does not handle", () => {
    const adapter = intercomAdapter({
      secret,
      onEvent: ({ topic }) =>
        topic === "conversation.user.created" ? { task: "notify", args: [] } : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: { topic: "conversation.admin.closed", data: { item: {} } },
      }),
    ).toBeNull();
    expect(adapter.map({ headers: {}, body: {} })).toBeNull();
  });

  it("honors a custom onEvent", () => {
    const adapter = intercomAdapter({
      secret,
      onEvent: ({ topic }) => (topic === "contact.created" ? { task: "notify", args: [] } : null),
    });
    expect(adapter.map({ headers: {}, body: { topic: "contact.created" } })).toEqual({
      task: "notify",
      args: [],
    });
  });
});
