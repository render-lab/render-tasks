import { fakeCtx } from "@render-lab/test-utils";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { webhookVerifyImpl } from "../src/webhookVerify.js";

const SECRET = "shhh";
const PAYLOAD = '{"event":"ping"}';

function sign(
  payload: string,
  secret: string,
  algorithm: "sha256" | "sha1" = "sha256",
  scheme: "hex" | "base64" = "hex",
): string {
  return createHmac(algorithm, secret).update(payload).digest(scheme);
}

describe("webhookVerifyImpl", () => {
  it("returns valid=true for a correct sha256/hex signature", async () => {
    const signature = sign(PAYLOAD, SECRET);
    const res = await webhookVerifyImpl(fakeCtx(), { payload: PAYLOAD, signature, secret: SECRET });
    expect(res.valid).toBe(true);
  });

  it("returns valid=false for a tampered signature", async () => {
    const res = await webhookVerifyImpl(fakeCtx(), {
      payload: PAYLOAD,
      signature: sign(PAYLOAD, "wrong-secret"),
      secret: SECRET,
    });
    expect(res.valid).toBe(false);
  });

  it("returns valid=false when the payload was tampered with", async () => {
    const signature = sign(PAYLOAD, SECRET);
    const res = await webhookVerifyImpl(fakeCtx(), {
      payload: '{"event":"attack"}',
      signature,
      secret: SECRET,
    });
    expect(res.valid).toBe(false);
  });

  it("verifies a base64 sha1 signature", async () => {
    const signature = sign(PAYLOAD, SECRET, "sha1", "base64");
    const res = await webhookVerifyImpl(fakeCtx(), {
      payload: PAYLOAD,
      signature,
      secret: SECRET,
      algorithm: "sha1",
      scheme: "base64",
    });
    expect(res.valid).toBe(true);
  });
});
