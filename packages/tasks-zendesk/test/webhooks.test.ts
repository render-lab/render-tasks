import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { zendeskAdapter, verifyZendeskSignature } from "../src/webhooks/index.js";

const secret = "zendesk-secret";
const timestamp = "2026-07-13T08:00:00Z";
const body = '{"type":"zen:event-type:ticket.status_changed","ticket":{"id":42}}';
const signature = createHmac("sha256", secret)
  .update(timestamp + body)
  .digest("base64");

describe("verifyZendeskSignature", () => {
  it("accepts the documented HMAC and rejects tampering", () => {
    expect(verifyZendeskSignature(secret, timestamp, body, signature)).toBe(true);
    expect(verifyZendeskSignature(secret, timestamp, body + "x", signature)).toBe(false);
  });

  it("rejects a signature made with the wrong secret", () => {
    const wrong = createHmac("sha256", "other").update(timestamp + body).digest("base64");
    expect(verifyZendeskSignature(secret, timestamp, body, wrong)).toBe(false);
  });

  it("rejects a missing signature or timestamp", () => {
    expect(verifyZendeskSignature(secret, timestamp, body, undefined)).toBe(false);
    expect(verifyZendeskSignature(secret, "", body, signature)).toBe(false);
  });

  it("rejects an unequal-length signature without throwing", () => {
    expect(verifyZendeskSignature(secret, timestamp, body, "abc")).toBe(false);
  });

  it("rejects a timestamp older than maxAgeSeconds from now", () => {
    const now = new Date("2026-07-13T09:00:00Z"); // one hour later
    expect(verifyZendeskSignature(secret, timestamp, body, signature, 300, now)).toBe(false);
    // Within the window it still verifies.
    const fresh = new Date("2026-07-13T08:02:00Z");
    expect(verifyZendeskSignature(secret, timestamp, body, signature, 300, fresh)).toBe(true);
  });

  it("rejects an unparseable timestamp when an age window is enforced", () => {
    expect(
      verifyZendeskSignature(secret, "not-a-date", body, signature, 300, new Date()),
    ).toBe(false);
  });
});

describe("Zendesk webhook adapter", () => {
  afterEach(() => {
    delete process.env.ZENDESK_WEBHOOK_SECRET;
  });

  it("maps a verified event without importing package task registration", () => {
    const adapter = zendeskAdapter({
      secret,
      maxAgeSeconds: 300,
      now: () => new Date("2026-07-13T08:01:00Z"),
      onEvent: ({ payload }) =>
        payload.ticket?.id === 42
          ? { task: "supportDataOps.run", args: [{ ticketId: 42 }] }
          : null,
    });
    expect(
      adapter.verify({
        rawBody: body,
        headers: {
          "x-zendesk-webhook-signature": signature,
          "x-zendesk-webhook-signature-timestamp": timestamp,
        },
      }),
    ).toBe(true);
    expect(adapter.map({ headers: {}, body: JSON.parse(body) })).toEqual({
      task: "supportDataOps.run",
      args: [{ ticketId: 42 }],
    });
  });

  it("fails verification closed when a header is missing", () => {
    const adapter = zendeskAdapter({ secret, onEvent: () => null });
    expect(adapter.verify({ rawBody: body, headers: {} })).toBe(false);
    expect(
      adapter.verify({
        rawBody: body,
        headers: { "x-zendesk-webhook-signature": signature },
      }),
    ).toBe(false);
  });

  it("reads ZENDESK_WEBHOOK_SECRET only when verify() runs", () => {
    const now = () => new Date("2026-07-13T08:01:00Z");
    const adapter = zendeskAdapter({ now, onEvent: () => null });
    const headers = {
      "x-zendesk-webhook-signature": signature,
      "x-zendesk-webhook-signature-timestamp": timestamp,
    };
    // No secret set: fails closed.
    expect(adapter.verify({ rawBody: body, headers })).toBe(false);
    process.env.ZENDESK_WEBHOOK_SECRET = secret;
    expect(adapter.verify({ rawBody: body, headers })).toBe(true);
  });

  it("derives the event from payload.type and drops ignored events", () => {
    const adapter = zendeskAdapter({
      secret,
      onEvent: ({ event }) =>
        event === "zen:event-type:ticket.status_changed" ? { task: "x", args: [] } : null,
    });
    expect(adapter.map({ headers: {}, body: JSON.parse(body) })).toEqual({ task: "x", args: [] });
    expect(adapter.map({ headers: {}, body: { type: "other" } })).toBeNull();
    expect(adapter.map({ headers: {}, body: {} })).toBeNull();
  });
});
