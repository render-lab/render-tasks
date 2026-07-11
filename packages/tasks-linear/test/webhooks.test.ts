import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { linearAdapter, verifyLinearSignature } from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifyLinearSignature", () => {
  const secret = "s3cr3t";
  const body = '{"type":"Issue","action":"create"}';

  it("accepts a valid signature", () => {
    expect(verifyLinearSignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyLinearSignature(secret, body + "x", sign(secret, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifyLinearSignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifyLinearSignature(secret, body, undefined)).toBe(false);
  });
});

describe("linearAdapter", () => {
  const secret = "s3cr3t";

  it("verifies with the provided secret against linear-signature", () => {
    const body = '{"type":"Issue","action":"create"}';
    const adapter = linearAdapter({ secret, onEvent: () => null });
    expect(adapter.verify({ headers: { "linear-signature": sign(secret, body) }, rawBody: body })).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps an Issue.create event when the caller supplies routing", () => {
    const adapter = linearAdapter({
      secret,
      onEvent: ({ type, action, payload }) =>
        type === "Issue" && action === "create"
          ? { task: "linear.onIssueCreated", args: [{ data: payload.data }] }
          : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: { type: "Issue", action: "create", data: { id: "iss_1" } },
      }),
    ).toEqual({ task: "linear.onIssueCreated", args: [{ data: { id: "iss_1" } }] });
  });

  it("ignores events the caller mapping does not handle", () => {
    const adapter = linearAdapter({
      secret,
      onEvent: ({ type, action }) =>
        type === "Issue" && action === "create" ? { task: "notify", args: [] } : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: { type: "Issue", action: "remove" },
      }),
    ).toBeNull();
    expect(adapter.map({ headers: {}, body: { type: "Comment", action: "create" } })).toBeNull();
  });

  it("honors a custom onEvent", () => {
    const adapter = linearAdapter({
      secret,
      onEvent: ({ type }) => (type === "Comment" ? { task: "notify", args: [] } : null),
    });
    expect(adapter.map({ headers: {}, body: { type: "Comment", action: "create" } })).toEqual({
      task: "notify",
      args: [],
    });
  });
});
