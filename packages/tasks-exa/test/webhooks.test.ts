import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { exaWebsetsAdapter, verifyExaSignature } from "../src/webhooks/index.js";

const NOW = 1_700_000_000;
const nowSeconds = () => NOW;

function sign(secret: string, t: number, body: string): string {
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return `t=${t},v1=${v1}`;
}

describe("verifyExaSignature", () => {
  const secret = "exa_whsec";
  const body = '{"id":"evt_1","object":"event","type":"webset.idle","data":{}}';
  const opts = { nowSeconds };

  it("accepts a valid signature over ${t}.${rawBody}", () => {
    expect(verifyExaSignature(secret, body, sign(secret, NOW, body), opts)).toBe(true);
  });

  it("accepts when any of several v1 entries matches", () => {
    const good = createHmac("sha256", secret).update(`${NOW}.${body}`).digest("hex");
    const header = `t=${NOW},v1=deadbeef,v1=${good}`;
    expect(verifyExaSignature(secret, body, header, opts)).toBe(true);
  });

  it("rejects the wrong secret", () => {
    expect(verifyExaSignature(secret, body, sign("other", NOW, body), opts)).toBe(false);
  });

  it("rejects a tampered body", () => {
    expect(verifyExaSignature(secret, body + "x", sign(secret, NOW, body), opts)).toBe(false);
  });

  it("rejects a missing signature header", () => {
    expect(verifyExaSignature(secret, body, undefined, opts)).toBe(false);
  });

  it("rejects a header with no timestamp", () => {
    const v1 = createHmac("sha256", secret).update(`${NOW}.${body}`).digest("hex");
    expect(verifyExaSignature(secret, body, `v1=${v1}`, opts)).toBe(false);
  });

  it("rejects a header with no v1", () => {
    expect(verifyExaSignature(secret, body, `t=${NOW}`, opts)).toBe(false);
  });

  it("rejects a malformed (non-numeric) timestamp", () => {
    const v1 = createHmac("sha256", secret).update(`nope.${body}`).digest("hex");
    expect(verifyExaSignature(secret, body, `t=nope,v1=${v1}`, opts)).toBe(false);
  });

  it("rejects malformed hex (unequal length) without throwing", () => {
    expect(verifyExaSignature(secret, body, `t=${NOW},v1=abc`, opts)).toBe(false);
  });

  it("rejects a timestamp older than the default tolerance", () => {
    const old = NOW - 301;
    expect(verifyExaSignature(secret, body, sign(secret, old, body), opts)).toBe(false);
  });

  it("rejects a timestamp newer than the default tolerance", () => {
    const future = NOW + 301;
    expect(verifyExaSignature(secret, body, sign(secret, future, body), opts)).toBe(false);
  });

  it("accepts a timestamp within an explicit widened tolerance", () => {
    const old = NOW - 301;
    expect(
      verifyExaSignature(secret, body, sign(secret, old, body), {
        nowSeconds,
        toleranceSeconds: 600,
      }),
    ).toBe(true);
  });
});

describe("exaWebsetsAdapter", () => {
  const secret = "exa_whsec";
  const body = '{"id":"evt_1","object":"event","type":"webset.idle","data":{}}';

  afterEach(() => {
    delete process.env.EXA_WEBHOOK_SECRET;
  });

  it("verifies against the exa-signature header with an explicit secret", () => {
    const adapter = exaWebsetsAdapter({ secret, nowSeconds, onEvent: () => null });
    expect(
      adapter.verify({ headers: { "exa-signature": sign(secret, NOW, body) }, rawBody: body }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("prefers an explicit secret over EXA_WEBHOOK_SECRET", () => {
    process.env.EXA_WEBHOOK_SECRET = "env_secret";
    const adapter = exaWebsetsAdapter({ secret, nowSeconds, onEvent: () => null });
    // Signed with the explicit secret, so the explicit secret must win.
    expect(
      adapter.verify({ headers: { "exa-signature": sign(secret, NOW, body) }, rawBody: body }),
    ).toBe(true);
  });

  it("reads EXA_WEBHOOK_SECRET only when verify() runs", () => {
    const adapter = exaWebsetsAdapter({ nowSeconds, onEvent: () => null });
    // No secret set yet: verify fails closed.
    expect(
      adapter.verify({ headers: { "exa-signature": sign(secret, NOW, body) }, rawBody: body }),
    ).toBe(false);
    // Set it, and the same adapter now verifies — the env read is lazy per call.
    process.env.EXA_WEBHOOK_SECRET = secret;
    expect(
      adapter.verify({ headers: { "exa-signature": sign(secret, NOW, body) }, rawBody: body }),
    ).toBe(true);
  });

  it("maps verified Websets events to a task dispatch", () => {
    const adapter = exaWebsetsAdapter({
      secret,
      nowSeconds,
      onEvent: ({ type, payload }) => ({ task: "research.onWebsetEvent", args: [{ type, id: payload.id }] }),
    });
    for (const type of [
      "webset.created",
      "webset.idle",
      "webset.item.created",
      "webset.item.enriched",
      "webset.deleted",
    ]) {
      expect(
        adapter.map({ headers: {}, body: { id: "evt_1", object: "event", type, data: {} } }),
      ).toEqual({ task: "research.onWebsetEvent", args: [{ type, id: "evt_1" }] });
    }
  });

  it("returns null for an ignored event type", () => {
    const adapter = exaWebsetsAdapter({
      secret,
      nowSeconds,
      onEvent: ({ type }) => (type === "webset.idle" ? { task: "t", args: [] } : null),
    });
    expect(
      adapter.map({ headers: {}, body: { id: "evt_1", object: "event", type: "webset.paused", data: {} } }),
    ).toBeNull();
  });
});
