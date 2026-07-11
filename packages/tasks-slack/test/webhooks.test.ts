import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { slackAdapter, verifySlackSignature } from "../src/webhooks/index.js";

function sign(secret: string, ts: string, body: string): string {
  return "v0=" + createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex");
}

describe("verifySlackSignature", () => {
  const secret = "s3cr3t";
  const ts = "1609459200";
  const body = '{"type":"event_callback"}';

  it("accepts a valid signature", () => {
    expect(verifySlackSignature(secret, body, ts, sign(secret, ts, body))).toBe(true);
  });
  it("rejects a tampered body", () => {
    expect(verifySlackSignature(secret, body + "x", ts, sign(secret, ts, body))).toBe(false);
  });
  it("rejects a signature made with the wrong secret", () => {
    expect(verifySlackSignature(secret, body, ts, sign("other", ts, body))).toBe(false);
  });
  it("rejects a missing signature", () => {
    expect(verifySlackSignature(secret, body, ts, undefined)).toBe(false);
  });
  it("rejects a missing timestamp", () => {
    expect(verifySlackSignature(secret, body, undefined, sign(secret, ts, body))).toBe(false);
  });
});

describe("slackAdapter", () => {
  const secret = "s3cr3t";
  const ts = "1609459200";

  it("verifies with the provided secret against x-slack-signature", () => {
    const body = '{"type":"event_callback"}';
    const adapter = slackAdapter({ secret, onEvent: () => null });
    expect(
      adapter.verify({
        headers: {
          "x-slack-signature": sign(secret, ts, body),
          "x-slack-request-timestamp": ts,
        },
        rawBody: body,
      }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("routes an app_mention event when the caller supplies routing", () => {
    const adapter = slackAdapter({
      secret,
      onEvent: ({ type, payload }) =>
        type === "app_mention"
          ? { task: "notify.mention", args: [{ channel: payload.event?.channel }] }
          : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: {
          type: "event_callback",
          event: { type: "app_mention", channel: "C123" },
        },
      }),
    ).toEqual({ task: "notify.mention", args: [{ channel: "C123" }] });
  });

  it("ignores events the caller mapping does not handle", () => {
    const adapter = slackAdapter({
      secret,
      onEvent: ({ type }) => (type === "app_mention" ? { task: "notify", args: [] } : null),
    });
    expect(
      adapter.map({
        headers: {},
        body: { type: "event_callback", event: { type: "message" } },
      }),
    ).toBeNull();
    expect(adapter.map({ headers: {}, body: { type: "url_verification" } })).toBeNull();
  });
});
