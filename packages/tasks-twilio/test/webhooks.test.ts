import { fakeCtx } from "@render-lab/test-utils";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  twilioAdapter,
  verifyTwilioRequest,
  type TwilioValidators,
} from "../src/webhooks/index.js";
import { parseFormParams } from "../src/webhook-validation.js";
import { verifyWebhookImpl } from "../src/verifyWebhook.js";
import type { TwilioDeps } from "../src/client.js";
import type { VerifyWebhookInput } from "../src/types.js";

const URL_ = "https://app.example.com/hooks/twilio";
const AUTH = "auth-token";

/** Validators that always pass, recording exactly how they were invoked. */
function recordingValidators(): TwilioValidators & {
  requestCalls: unknown[][];
  bodyCalls: unknown[][];
} {
  const requestCalls: unknown[][] = [];
  const bodyCalls: unknown[][] = [];
  return {
    requestCalls,
    bodyCalls,
    validateRequest: (...args) => {
      requestCalls.push(args);
      return true;
    },
    validateRequestWithBody: (...args) => {
      bodyCalls.push(args);
      return true;
    },
  };
}

describe("verifyTwilioRequest", () => {
  it("parses form params and calls validateRequest", () => {
    const validators = recordingValidators();
    const rawBody = "MessageSid=SM1&MessageStatus=delivered&To=%2B15550002222";
    const input: VerifyWebhookInput = {
      url: URL_,
      signature: "sig",
      rawBody,
      contentType: "application/x-www-form-urlencoded",
    };
    expect(verifyTwilioRequest(input, AUTH, validators)).toBe(true);
    expect(validators.requestCalls).toHaveLength(1);
    expect(validators.requestCalls[0]).toEqual([
      AUTH,
      "sig",
      URL_,
      { MessageSid: "SM1", MessageStatus: "delivered", To: "+15550002222" },
    ]);
    expect(validators.bodyCalls).toHaveLength(0);
  });

  it("passes the untouched raw body and URL to validateRequestWithBody for JSON", () => {
    const validators = recordingValidators();
    const rawBody = '{"MessageSid":"SM1","MessageStatus":"delivered"}';
    const input: VerifyWebhookInput = {
      url: URL_ + "?bodySHA256=abc",
      signature: "sig",
      rawBody,
      contentType: "application/json",
    };
    expect(verifyTwilioRequest(input, AUTH, validators)).toBe(true);
    expect(validators.bodyCalls[0]).toEqual([AUTH, "sig", URL_ + "?bodySHA256=abc", rawBody]);
    expect(validators.requestCalls).toHaveLength(0);
  });

  it("fails closed on a missing signature or auth token", () => {
    const validators = recordingValidators();
    const base: VerifyWebhookInput = {
      url: URL_,
      signature: "",
      rawBody: "a=b",
      contentType: "application/x-www-form-urlencoded",
    };
    expect(verifyTwilioRequest(base, AUTH, validators)).toBe(false);
    expect(verifyTwilioRequest({ ...base, signature: "sig" }, "", validators)).toBe(false);
    expect(validators.requestCalls).toHaveLength(0);
  });
});

describe("parseFormParams", () => {
  it("keeps the last value of a repeated key", () => {
    expect(parseFormParams("k=a&k=b&other=c")).toEqual({ k: "b", other: "c" });
  });
});

describe("twilioAdapter", () => {
  const body = "MessageSid=SM1&MessageStatus=delivered";

  it("verifies against x-twilio-signature and the configured URL", () => {
    const validators = recordingValidators();
    const adapter = twilioAdapter({
      url: URL_,
      authToken: AUTH,
      validators,
      onEvent: () => null,
    });
    expect(
      adapter.verify({ headers: { "x-twilio-signature": "sig" }, rawBody: body }),
    ).toBe(true);
    expect(validators.requestCalls[0]?.[2]).toBe(URL_);
    // Missing signature fails closed.
    expect(adapter.verify({ headers: {}, rawBody: body })).toBe(false);
  });

  it("reads TWILIO_AUTH_TOKEN only inside verify()", () => {
    const validators = recordingValidators();
    const adapter = twilioAdapter({ url: URL_, validators, onEvent: () => null });
    // No token set: fail closed without throwing.
    delete process.env.TWILIO_AUTH_TOKEN;
    expect(
      adapter.verify({ headers: { "x-twilio-signature": "sig" }, rawBody: body }),
    ).toBe(false);
    // Set it, and the same adapter now verifies — the env read is lazy per call.
    process.env.TWILIO_AUTH_TOKEN = AUTH;
    expect(
      adapter.verify({ headers: { "x-twilio-signature": "sig" }, rawBody: body }),
    ).toBe(true);
    delete process.env.TWILIO_AUTH_TOKEN;
  });

  it("maps a verified status callback to a caller-provided dispatch", () => {
    const adapter = twilioAdapter({
      url: URL_,
      authToken: AUTH,
      validators: recordingValidators(),
      onEvent: ({ payload }) =>
        payload.MessageStatus === "delivered"
          ? { task: "supportDataOps.onDelivery", args: [{ sid: payload.MessageSid }] }
          : null,
    });
    expect(
      adapter.map({
        headers: {},
        body: { MessageSid: "SM1", MessageStatus: "delivered" },
      }),
    ).toEqual({ task: "supportDataOps.onDelivery", args: [{ sid: "SM1" }] });
    expect(adapter.map({ headers: {}, body: { MessageStatus: "queued" } })).toBeNull();
  });

  it("defaults to JSON body validation when configured", () => {
    const validators = recordingValidators();
    const adapter = twilioAdapter({
      url: URL_,
      authToken: AUTH,
      contentType: "application/json",
      validators,
      onEvent: () => null,
    });
    const json = '{"MessageSid":"SM1"}';
    adapter.verify({ headers: { "x-twilio-signature": "sig" }, rawBody: json });
    expect(validators.bodyCalls[0]).toEqual([AUTH, "sig", URL_, json]);
  });

  it("is registration-free: no root or SDK-client import in the subpath", () => {
    const source = readFileSync(
      fileURLToPath(new URL("../src/webhooks/index.ts", import.meta.url)),
      "utf8",
    );
    expect(source).not.toMatch(/from "\.\.\/index\.js"/);
    expect(source).not.toMatch(/@renderinc\/sdk/);
    expect(source).not.toMatch(/task\(/);
  });
});

describe("verifyWebhookImpl", () => {
  it("reads the auth token lazily and fails closed on a bogus signature", async () => {
    const authToken = vi.fn(() => AUTH);
    const deps: TwilioDeps = {
      twilio: {} as TwilioDeps["twilio"],
      authToken,
    };
    const result = await verifyWebhookImpl(
      fakeCtx(),
      {
        url: URL_,
        signature: "not-a-real-signature",
        rawBody: "MessageSid=SM1",
        contentType: "application/x-www-form-urlencoded",
      },
      deps,
    );
    expect(result).toEqual({ valid: false });
    expect(authToken).toHaveBeenCalledTimes(1);
  });
});
