import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_TOLERANCE_SECONDS,
  elevenLabsAdapter,
  verifyElevenLabsSignature,
} from "../src/webhooks/index.js";

const NOW_MS = 1_700_000_000_000;
const NOW_SECONDS = Math.floor(NOW_MS / 1000);
const now = () => NOW_MS;

/** Build the `t=<unix>,v0=<hmac>` header ElevenLabs sends. */
function sign(secret: string, body: string, ts: number = NOW_SECONDS): string {
  const v0 = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return `t=${ts},v0=${v0}`;
}

describe("verifyElevenLabsSignature", () => {
  const secret = "el_secret";
  const body = '{"type":"dubbing.completed","data":{"dubbing_id":"dub_1"}}';

  it("accepts a valid signature over `${t}.${rawBody}`", () => {
    expect(verifyElevenLabsSignature(secret, body, sign(secret, body), { now })).toBe(
      true,
    );
  });

  it("rejects a tampered body", () => {
    expect(
      verifyElevenLabsSignature(secret, body + "x", sign(secret, body), { now }),
    ).toBe(false);
  });

  it("rejects a signature made with the wrong secret", () => {
    expect(
      verifyElevenLabsSignature(secret, body, sign("other", body), { now }),
    ).toBe(false);
  });

  it("rejects a missing header", () => {
    expect(verifyElevenLabsSignature(secret, body, undefined, { now })).toBe(false);
  });

  it("rejects a header without a v0 signature", () => {
    expect(verifyElevenLabsSignature(secret, body, `t=${NOW_SECONDS}`, { now })).toBe(
      false,
    );
  });

  it("rejects an expired timestamp beyond the default tolerance", () => {
    const oldTs = NOW_SECONDS - DEFAULT_TOLERANCE_SECONDS - 1;
    expect(
      verifyElevenLabsSignature(secret, body, sign(secret, body, oldTs), { now }),
    ).toBe(false);
  });

  it("rejects a future timestamp beyond tolerance", () => {
    const futureTs = NOW_SECONDS + DEFAULT_TOLERANCE_SECONDS + 1;
    expect(
      verifyElevenLabsSignature(secret, body, sign(secret, body, futureTs), { now }),
    ).toBe(false);
  });

  it("accepts a timestamp within an explicit tolerance", () => {
    const ts = NOW_SECONDS - 100;
    expect(
      verifyElevenLabsSignature(secret, body, sign(secret, body, ts), {
        now,
        toleranceSeconds: 200,
      }),
    ).toBe(true);
  });

  it("rejects malformed hex (unequal length) without throwing", () => {
    expect(verifyElevenLabsSignature(secret, body, `t=${NOW_SECONDS},v0=abc`, { now })).toBe(
      false,
    );
  });
});

describe("elevenLabsAdapter", () => {
  const secret = "el_secret";
  const body = '{"type":"dubbing.completed","data":{"dubbing_id":"dub_1"}}';

  afterEach(() => {
    delete process.env.ELEVENLABS_WEBHOOK_SECRET;
  });

  it("verifies against the ElevenLabs-Signature header with an explicit secret", () => {
    const adapter = elevenLabsAdapter({ secret, now, onEvent: () => null });
    expect(
      adapter.verify({
        headers: { "elevenlabs-signature": sign(secret, body) },
        rawBody: body,
      }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("reads ELEVENLABS_WEBHOOK_SECRET only when verify() runs", () => {
    const adapter = elevenLabsAdapter({ now, onEvent: () => null });
    // No secret set yet: verify fails closed.
    expect(
      adapter.verify({
        headers: { "elevenlabs-signature": sign(secret, body) },
        rawBody: body,
      }),
    ).toBe(false);
    // Set it, and the same adapter now verifies — the env read is lazy per call.
    process.env.ELEVENLABS_WEBHOOK_SECRET = secret;
    expect(
      adapter.verify({
        headers: { "elevenlabs-signature": sign(secret, body) },
        rawBody: body,
      }),
    ).toBe(true);
  });

  it("maps a verified event through onEvent by its type", () => {
    const adapter = elevenLabsAdapter({
      secret,
      now,
      onEvent: ({ type, payload }) =>
        type === "dubbing.completed"
          ? { task: "elevenlabs.exportDubbing", args: [payload.data] }
          : null,
    });
    const dispatch = adapter.map({ headers: {}, body: JSON.parse(body) });
    expect(dispatch).toEqual({
      task: "elevenlabs.exportDubbing",
      args: [{ dubbing_id: "dub_1" }],
    });
  });

  it("ignores an event the caller does not handle", () => {
    const adapter = elevenLabsAdapter({ secret, now, onEvent: () => null });
    expect(adapter.map({ headers: {}, body: { type: "voice.created" } })).toBeNull();
  });
});
