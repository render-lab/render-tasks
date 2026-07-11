import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pagerdutyAdapter, verifyPagerdutySignature } from "../src/webhooks/index.js";

function sign(secret: string, body: string): string {
  return "v1=" + createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifyPagerdutySignature", () => {
  const secret = "s3cr3t";
  const body = '{"event":{"event_type":"incident.triggered"}}';

  it("accepts a valid signature", () => {
    expect(verifyPagerdutySignature(secret, body, sign(secret, body))).toBe(true);
  });
  it("accepts a valid signature among several in the header (rotation)", () => {
    const header = `v1=deadbeef,${sign(secret, body)}`;
    expect(verifyPagerdutySignature(secret, body, header)).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifyPagerdutySignature(secret, body + "x", sign(secret, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifyPagerdutySignature(secret, body, sign("other", body))).toBe(false);
  });
  it("rejects a missing header", () => {
    expect(verifyPagerdutySignature(secret, body, undefined)).toBe(false);
  });
});

describe("pagerdutyAdapter", () => {
  const secret = "s3cr3t";

  it("verifies with the provided secret against x-pagerduty-signature", () => {
    const body = '{"event":{"event_type":"incident.triggered"}}';
    const adapter = pagerdutyAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "x-pagerduty-signature": sign(secret, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("maps an incident.triggered event when the caller supplies routing", () => {
    const adapter = pagerdutyAdapter({
      secret,
      onEvent: ({ eventType, payload }) =>
        eventType === "incident.triggered"
          ? { task: "oncall.notify", args: [{ data: payload.event?.data }] }
          : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: { event: { event_type: "incident.triggered", data: { id: "PABC123" } } },
      }),
    ).toEqual({ task: "oncall.notify", args: [{ data: { id: "PABC123" } }] });
  });

  it("ignores events the caller mapping does not handle", () => {
    const adapter = pagerdutyAdapter({
      secret,
      onEvent: ({ eventType }) =>
        eventType === "incident.triggered" ? { task: "notify", args: [] } : null,
    });
    expect(
      adapter.map({ headers: {}, body: { event: { event_type: "incident.resolved" } } }),
    ).toBeNull();
    expect(adapter.map({ headers: {}, body: {} })).toBeNull();
  });
});
