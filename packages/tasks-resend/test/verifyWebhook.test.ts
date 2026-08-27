import { fakeCtx } from "@render-lab/test-utils";
import { createHmac, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { verifyWebhookImpl } from "../src/verifyWebhook.js";

/** Produce a `whsec_`-prefixed secret and its raw key bytes, like Resend. */
function makeSecret(): { secret: string; keyBytes: Buffer } {
  const keyBytes = randomBytes(24);
  return { secret: `whsec_${keyBytes.toString("base64")}`, keyBytes };
}

/** Sign a payload the way Svix (Resend) does, given the raw HMAC key bytes. */
function sign(
  keyBytes: Buffer,
  svixId: string,
  svixTimestamp: string,
  payload: string,
): string {
  const digest = createHmac("sha256", keyBytes)
    .update(`${svixId}.${svixTimestamp}.${payload}`)
    .digest("base64");
  return `v1,${digest}`;
}

const svixId = "msg_123";
const svixTimestamp = "1720000000";
const payload = JSON.stringify({
  type: "email.delivered",
  data: { email_id: "re_99", to: ["a@b.co"] },
});

afterEach(() => {
  delete process.env.RESEND_WEBHOOK_SECRET;
});

describe("verifyWebhookImpl", () => {
  it("accepts a correctly signed payload and returns the parsed event", async () => {
    const { secret, keyBytes } = makeSecret();
    const res = await verifyWebhookImpl(fakeCtx(), {
      payload,
      headers: {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": sign(keyBytes, svixId, svixTimestamp, payload),
      },
      secret,
    });
    expect(res).toEqual({
      id: "re_99",
      type: "email.delivered",
      verified: true,
      data: { email_id: "re_99", to: ["a@b.co"] },
    });
  });

  it("accepts when any space-separated v1 entry matches", async () => {
    const { secret, keyBytes } = makeSecret();
    const good = sign(keyBytes, svixId, svixTimestamp, payload);
    const res = await verifyWebhookImpl(fakeCtx(), {
      payload,
      headers: {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": `v1,Zm9vYmFy ${good}`,
      },
      secret,
    });
    expect(res.verified).toBe(true);
  });

  it("reads the secret from RESEND_WEBHOOK_SECRET when not passed", async () => {
    const { secret, keyBytes } = makeSecret();
    process.env.RESEND_WEBHOOK_SECRET = secret;
    const res = await verifyWebhookImpl(fakeCtx(), {
      payload,
      headers: {
        "svix-id": svixId,
        "svix-timestamp": svixTimestamp,
        "svix-signature": sign(keyBytes, svixId, svixTimestamp, payload),
      },
    });
    expect(res.verified).toBe(true);
  });

  it("rejects a tampered payload", async () => {
    const { secret, keyBytes } = makeSecret();
    const signature = sign(keyBytes, svixId, svixTimestamp, payload);
    await expect(
      verifyWebhookImpl(fakeCtx(), {
        payload: payload.replace("re_99", "re_HACKED"),
        headers: {
          "svix-id": svixId,
          "svix-timestamp": svixTimestamp,
          "svix-signature": signature,
        },
        secret,
      }),
    ).rejects.toThrow(/Invalid Resend webhook signature/);
  });

  it("rejects a signature made with the wrong secret", async () => {
    const signer = makeSecret();
    const verifier = makeSecret();
    await expect(
      verifyWebhookImpl(fakeCtx(), {
        payload,
        headers: {
          "svix-id": svixId,
          "svix-timestamp": svixTimestamp,
          "svix-signature": sign(
            signer.keyBytes,
            svixId,
            svixTimestamp,
            payload,
          ),
        },
        secret: verifier.secret,
      }),
    ).rejects.toThrow(/Invalid Resend webhook signature/);
  });

  it("throws when no secret is available", async () => {
    await expect(
      verifyWebhookImpl(fakeCtx(), {
        payload,
        headers: {
          "svix-id": svixId,
          "svix-timestamp": svixTimestamp,
          "svix-signature": "v1,whatever",
        },
      }),
    ).rejects.toThrow(/RESEND_WEBHOOK_SECRET required/);
  });

  it("throws when a Svix header is missing", async () => {
    const { secret } = makeSecret();
    await expect(
      verifyWebhookImpl(fakeCtx(), {
        payload,
        headers: {
          "svix-id": "",
          "svix-timestamp": svixTimestamp,
          "svix-signature": "v1,whatever",
        },
        secret,
      }),
    ).rejects.toThrow(/Missing svix-id/);
  });
});
