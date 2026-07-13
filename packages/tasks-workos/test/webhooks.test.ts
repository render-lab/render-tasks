import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  verifyWorkOSSignature,
  workOSAdapter,
} from "../src/webhooks/index.js";

const secret = "workos_endpoint_secret";
const body = '{"id":"event_1","event":"dsync.user.created"}';
const NOW = 1_700_000_000_000;

/** Build a `WorkOS-Signature` header for a timestamp over `${t}.${rawBody}`. */
function sign(t: number, rawBody: string, withSecret = secret): string {
  const v1 = createHmac("sha256", withSecret)
    .update(`${t}.${rawBody}`)
    .digest("hex");
  return `t=${t},v1=${v1}`;
}

describe("verifyWorkOSSignature", () => {
  it("accepts a valid signature within tolerance", () => {
    expect(verifyWorkOSSignature(secret, body, sign(NOW, body), NOW)).toBe(true);
  });

  it("rejects a missing header", () => {
    expect(verifyWorkOSSignature(secret, body, undefined, NOW)).toBe(false);
  });

  it("rejects a header missing the timestamp field", () => {
    const v1 = createHmac("sha256", secret)
      .update(`${NOW}.${body}`)
      .digest("hex");
    expect(verifyWorkOSSignature(secret, body, `v1=${v1}`, NOW)).toBe(false);
  });

  it("rejects a header missing the v1 field", () => {
    expect(verifyWorkOSSignature(secret, body, `t=${NOW}`, NOW)).toBe(false);
  });

  it("rejects a malformed (non-numeric) timestamp", () => {
    const v1 = createHmac("sha256", secret)
      .update(`notanumber.${body}`)
      .digest("hex");
    expect(
      verifyWorkOSSignature(secret, body, `t=notanumber,v1=${v1}`, NOW),
    ).toBe(false);
  });

  it("rejects a wrong digest (wrong secret)", () => {
    expect(
      verifyWorkOSSignature(secret, body, sign(NOW, body, "other"), NOW),
    ).toBe(false);
  });

  it("rejects a tampered body", () => {
    expect(
      verifyWorkOSSignature(secret, body, sign(NOW, body + "x"), NOW),
    ).toBe(false);
  });

  it("accepts when any of multiple v1 values matches", () => {
    const good = createHmac("sha256", secret)
      .update(`${NOW}.${body}`)
      .digest("hex");
    const header = `t=${NOW},v1=deadbeef,v1=${good}`;
    expect(verifyWorkOSSignature(secret, body, header, NOW)).toBe(true);
  });

  it("rejects a timestamp older than the tolerance", () => {
    const stale = NOW - 200_000;
    expect(
      verifyWorkOSSignature(secret, body, sign(stale, body), NOW, 180_000),
    ).toBe(false);
  });

  it("rejects a timestamp too far in the future", () => {
    const future = NOW + 200_000;
    expect(
      verifyWorkOSSignature(secret, body, sign(future, body), NOW, 180_000),
    ).toBe(false);
  });
});

describe("workOSAdapter", () => {
  afterEach(() => {
    delete process.env.WORKOS_WEBHOOK_SECRET;
  });

  const req = (rawBody: string, signature?: string) => ({
    headers: signature ? { "workos-signature": signature } : {},
    rawBody,
  });

  it("verifies with an explicit secret and injected clock, then maps by event", () => {
    const adapter = workOSAdapter({
      secret,
      now: () => NOW,
      onEvent: ({ event, payload }) => ({
        task: "demo.handle",
        args: [event, payload.id],
      }),
    });
    expect(adapter.verify(req(body, sign(NOW, body)))).toBe(true);
    const dispatch = adapter.map({
      headers: {},
      body: { id: "event_1", event: "dsync.user.created" },
    });
    expect(dispatch).toEqual({
      task: "demo.handle",
      args: ["dsync.user.created", "event_1"],
    });
  });

  it("returns false when no secret is configured", () => {
    const adapter = workOSAdapter({ now: () => NOW, onEvent: () => null });
    expect(adapter.verify(req(body, sign(NOW, body)))).toBe(false);
  });

  it("reads WORKOS_WEBHOOK_SECRET lazily inside verify", () => {
    process.env.WORKOS_WEBHOOK_SECRET = secret;
    const adapter = workOSAdapter({ now: () => NOW, onEvent: () => null });
    expect(adapter.verify(req(body, sign(NOW, body)))).toBe(true);
  });
});
