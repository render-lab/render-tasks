import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  cloudinaryAdapter,
  verifyCloudinarySignature,
} from "../src/webhooks/index.js";

const NOW_MS = 1_752_000_000_000; // fixed clock for deterministic tolerance tests
const now = () => NOW_MS;
const nowSeconds = Math.floor(NOW_MS / 1000);

function sign(apiSecret: string, body: string, timestamp: string): string {
  return createHash("sha1")
    .update(body + timestamp + apiSecret)
    .digest("hex");
}

describe("verifyCloudinarySignature", () => {
  const apiSecret = "cld_secret";
  const body = '{"notification_type":"upload","public_id":"wave-4/img"}';
  const ts = String(nowSeconds);

  it("accepts a valid signature over the exact raw body", () => {
    expect(
      verifyCloudinarySignature(apiSecret, body, sign(apiSecret, body, ts), ts, { now }),
    ).toBe(true);
  });

  it("rejects a signature made with the wrong secret", () => {
    expect(
      verifyCloudinarySignature(apiSecret, body, sign("other", body, ts), ts, { now }),
    ).toBe(false);
  });

  it("rejects a tampered body", () => {
    expect(
      verifyCloudinarySignature(apiSecret, body, sign(apiSecret, body + "x", ts), ts, {
        now,
      }),
    ).toBe(false);
  });

  it("rejects a missing signature or timestamp", () => {
    expect(verifyCloudinarySignature(apiSecret, body, undefined, ts, { now })).toBe(false);
    expect(
      verifyCloudinarySignature(apiSecret, body, sign(apiSecret, body, ts), undefined, {
        now,
      }),
    ).toBe(false);
  });

  it("rejects malformed hex (unequal length) without throwing", () => {
    expect(verifyCloudinarySignature(apiSecret, body, "abc", ts, { now })).toBe(false);
  });

  it("rejects an expired timestamp beyond the two-hour tolerance", () => {
    const oldTs = String(nowSeconds - 3 * 60 * 60);
    expect(
      verifyCloudinarySignature(apiSecret, body, sign(apiSecret, body, oldTs), oldTs, {
        now,
      }),
    ).toBe(false);
  });

  it("rejects a future timestamp beyond tolerance", () => {
    const futureTs = String(nowSeconds + 3 * 60 * 60);
    expect(
      verifyCloudinarySignature(
        apiSecret,
        body,
        sign(apiSecret, body, futureTs),
        futureTs,
        { now },
      ),
    ).toBe(false);
  });

  it("accepts a timestamp inside the default two-hour tolerance", () => {
    const recentTs = String(nowSeconds - 60 * 60);
    expect(
      verifyCloudinarySignature(
        apiSecret,
        body,
        sign(apiSecret, body, recentTs),
        recentTs,
        { now },
      ),
    ).toBe(true);
  });
});

describe("cloudinaryAdapter", () => {
  const apiSecret = "cld_secret";
  const body = '{"notification_type":"upload","public_id":"wave-4/img"}';
  const ts = String(nowSeconds);

  afterEach(() => {
    delete process.env.CLOUDINARY_API_SECRET;
  });

  it("verifies against x-cld-signature with an explicit secret", () => {
    const adapter = cloudinaryAdapter({ apiSecret, now, onEvent: () => null });
    expect(
      adapter.verify({
        headers: {
          "x-cld-signature": sign(apiSecret, body, ts),
          "x-cld-timestamp": ts,
        },
        rawBody: body,
      }),
    ).toBe(true);
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("reads CLOUDINARY_API_SECRET only when verify() runs", () => {
    const adapter = cloudinaryAdapter({ now, onEvent: () => null });
    const headers = {
      "x-cld-signature": sign(apiSecret, body, ts),
      "x-cld-timestamp": ts,
    };
    // No secret set yet: verify fails closed.
    expect(adapter.verify({ headers, rawBody: body })).toBe(false);
    // Set it, and the same adapter now verifies — the env read is lazy per call.
    process.env.CLOUDINARY_API_SECRET = apiSecret;
    expect(adapter.verify({ headers, rawBody: body })).toBe(true);
  });

  it("maps a notification payload through onEvent", () => {
    const adapter = cloudinaryAdapter({
      apiSecret,
      now,
      onEvent: ({ notificationType, payload }) => ({
        task: "media.handle",
        args: [{ notificationType, publicId: payload.public_id }],
      }),
    });
    expect(
      adapter.map({
        headers: {},
        body: { notification_type: "eager", public_id: "wave-4/img" },
      }),
    ).toEqual({
      task: "media.handle",
      args: [{ notificationType: "eager", publicId: "wave-4/img" }],
    });
  });

  it("maps a body with no notification_type to an empty type string", () => {
    const adapter = cloudinaryAdapter({
      apiSecret,
      now,
      onEvent: ({ notificationType }) =>
        notificationType === "" ? null : { task: "x", args: [] },
    });
    expect(adapter.map({ headers: {}, body: {} })).toBeNull();
  });
});
