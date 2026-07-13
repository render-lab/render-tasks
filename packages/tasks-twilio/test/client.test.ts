import { describe, expect, it, vi } from "vitest";
import { twilioSdkPort, type TwilioSdk } from "../src/client.js";

// --- Structural fake -------------------------------------------------------
//
// A hermetic fake of only the `twilio` surface the port touches. No network, no
// credentials, no real SDK. `makeFakeSdk` records the service SIDs the port
// routes through so the fallback tests can assert on them.

interface FakeCalls {
  conversationServiceSids: string[];
  verifyServiceSids: string[];
}

const sdkMessage = {
  sid: "SM1",
  from: "+15550001111",
  to: "+15550002222",
  body: "hi",
  status: "delivered",
  direction: "outbound-api",
  errorCode: null,
  errorMessage: null,
  dateCreated: new Date("2026-07-13T08:00:00Z"),
  dateUpdated: new Date("2026-07-13T08:01:00Z"),
  dateSent: new Date("2026-07-13T08:00:30Z"),
  numSegments: "1",
  price: "-0.0075",
  priceUnit: "USD",
};

const sdkConversationMessage = {
  sid: "IM1",
  conversationSid: "CH1",
  author: "agent",
  body: "reply",
  index: 3,
  dateCreated: new Date("2026-07-13T08:00:00Z"),
};

const sdkVerification = {
  sid: "VE1",
  to: "+15550002222",
  channel: "sms",
  status: "pending",
  valid: false,
};

function makeFakeSdk(calls: FakeCalls): TwilioSdk {
  const conversationMessages = {
    create: vi.fn(async () => sdkConversationMessage),
    page: vi.fn(async () => ({
      instances: [sdkConversationMessage],
      nextPageUrl: undefined,
    })),
  };
  const conversationList = (_conversationSid: string) => ({
    messages: conversationMessages,
  });

  const messages = Object.assign(
    (_messageSid: string) => ({
      fetch: vi.fn(async () => sdkMessage),
      update: vi.fn(async () => ({ ...sdkMessage, status: "canceled" })),
    }),
    {
      create: vi.fn(async () => sdkMessage),
      page: vi.fn(async () => ({
        instances: [sdkMessage],
        nextPageUrl:
          "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json?PageSize=50&PageToken=PAnext",
      })),
    },
  );

  return {
    messages,
    conversations: {
      v1: {
        services: (serviceSid: string) => {
          calls.conversationServiceSids.push(serviceSid);
          return { conversations: conversationList };
        },
        conversations: conversationList,
      },
    },
    verify: {
      v2: {
        services: (serviceSid: string) => {
          calls.verifyServiceSids.push(serviceSid);
          return {
            verifications: { create: vi.fn(async () => sdkVerification) },
            verificationChecks: {
              create: vi.fn(async () => ({ ...sdkVerification, status: "approved", valid: true })),
            },
          };
        },
      },
    },
  } as unknown as TwilioSdk;
}

const baseEnv = (): NodeJS.ProcessEnv => ({
  TWILIO_ACCOUNT_SID: "AC123",
  TWILIO_AUTH_TOKEN: "token",
});

describe("twilioSdkPort", () => {
  it("constructs the client lazily and disables automatic retries", async () => {
    const calls: FakeCalls = { conversationServiceSids: [], verifyServiceSids: [] };
    const clientFactory = vi.fn(() => makeFakeSdk(calls) as never);
    const port = twilioSdkPort({ env: baseEnv(), clientFactory });

    // No client is constructed until the first operation.
    expect(clientFactory).not.toHaveBeenCalled();

    await port.getMessage("SM1");
    expect(clientFactory).toHaveBeenCalledWith("AC123", "token", { autoRetry: false });

    // A second call reuses the same lazily-constructed client.
    await port.getMessage("SM1");
    expect(clientFactory).toHaveBeenCalledTimes(1);
  });

  it("requires TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN, read lazily", async () => {
    const clientFactory = vi.fn(
      () => makeFakeSdk({ conversationServiceSids: [], verifyServiceSids: [] }) as never,
    );
    const port = twilioSdkPort({ env: {}, clientFactory });
    await expect(port.getMessage("SM1")).rejects.toThrow("TWILIO_ACCOUNT_SID");
    expect(clientFactory).not.toHaveBeenCalled();
  });

  it("maps SDK message instances to JSON DTOs with ISO dates", async () => {
    const port = twilioSdkPort({
      env: baseEnv(),
      clientFactory: () =>
        makeFakeSdk({ conversationServiceSids: [], verifyServiceSids: [] }) as never,
    });
    const message = await port.getMessage("SM1");
    expect(message).toEqual({
      sid: "SM1",
      from: "+15550001111",
      to: "+15550002222",
      body: "hi",
      status: "delivered",
      direction: "outbound-api",
      errorCode: null,
      errorMessage: null,
      dateCreated: "2026-07-13T08:00:00.000Z",
      dateUpdated: "2026-07-13T08:01:00.000Z",
      dateSent: "2026-07-13T08:00:30.000Z",
      numSegments: "1",
      price: "-0.0075",
      priceUnit: "USD",
    });
  });

  it("extracts the opaque PageToken from the next page URL", async () => {
    const port = twilioSdkPort({
      env: baseEnv(),
      clientFactory: () =>
        makeFakeSdk({ conversationServiceSids: [], verifyServiceSids: [] }) as never,
    });
    const page = await port.listMessages({ pageSize: 50 });
    expect(page.messages).toHaveLength(1);
    expect(page.nextPageToken).toBe("PAnext");
  });

  it("rejects an out-of-range page size before any network call", async () => {
    const port = twilioSdkPort({
      env: baseEnv(),
      clientFactory: () =>
        makeFakeSdk({ conversationServiceSids: [], verifyServiceSids: [] }) as never,
    });
    await expect(port.listMessages({ pageSize: 5_000 })).rejects.toThrow("pageSize");
  });

  it("requires exactly one of from and messagingServiceSid", async () => {
    const port = twilioSdkPort({
      env: baseEnv(),
      clientFactory: () =>
        makeFakeSdk({ conversationServiceSids: [], verifyServiceSids: [] }) as never,
    });
    await expect(
      port.sendMessage({ to: "+15550002222", body: "hi" }),
    ).rejects.toThrow("exactly one");
    await expect(
      port.sendMessage({
        to: "+15550002222",
        body: "hi",
        from: "+15550001111",
        messagingServiceSid: "MG1",
      }),
    ).rejects.toThrow("exactly one");
  });

  it("requires a messaging service and valid timestamp when scheduling", async () => {
    const port = twilioSdkPort({
      env: baseEnv(),
      clientFactory: () =>
        makeFakeSdk({ conversationServiceSids: [], verifyServiceSids: [] }) as never,
    });
    await expect(
      port.sendMessage({
        to: "+15550002222",
        body: "hi",
        from: "+15550001111",
        sendAt: "2026-07-13T09:00:00Z",
      }),
    ).rejects.toThrow("messagingServiceSid");
    await expect(
      port.sendMessage({
        to: "+15550002222",
        body: "hi",
        messagingServiceSid: "MG1",
        sendAt: "not-a-date",
      }),
    ).rejects.toThrow("ISO 8601");
  });

  it("falls back to the Conversations service SID from the environment", async () => {
    const calls: FakeCalls = { conversationServiceSids: [], verifyServiceSids: [] };
    const port = twilioSdkPort({
      env: { ...baseEnv(), TWILIO_CONVERSATIONS_SERVICE_SID: "IS_env" },
      clientFactory: () => makeFakeSdk(calls) as never,
    });
    await port.replyToConversation({ conversationSid: "CH1", author: "agent", body: "reply" });
    expect(calls.conversationServiceSids).toEqual(["IS_env"]);

    // An explicit input service SID overrides the environment fallback.
    await port.replyToConversation({
      conversationSid: "CH1",
      author: "agent",
      body: "reply",
      serviceSid: "IS_input",
    });
    expect(calls.conversationServiceSids).toEqual(["IS_env", "IS_input"]);
  });

  it("falls back to the Verify service SID from the environment", async () => {
    const calls: FakeCalls = { conversationServiceSids: [], verifyServiceSids: [] };
    const port = twilioSdkPort({
      env: { ...baseEnv(), TWILIO_VERIFY_SERVICE_SID: "VA_env" },
      clientFactory: () => makeFakeSdk(calls) as never,
    });
    const verification = await port.startVerification({ to: "+15550002222", channel: "sms" });
    expect(calls.verifyServiceSids).toEqual(["VA_env"]);
    expect(verification).toEqual({
      sid: "VE1",
      to: "+15550002222",
      channel: "sms",
      status: "pending",
      valid: false,
    });
  });

  it("throws a clear error when no Verify service SID is available", async () => {
    const port = twilioSdkPort({
      env: baseEnv(),
      clientFactory: () =>
        makeFakeSdk({ conversationServiceSids: [], verifyServiceSids: [] }) as never,
    });
    await expect(
      port.checkVerification({ to: "+15550002222", code: "123456" }),
    ).rejects.toThrow("TWILIO_VERIFY_SERVICE_SID");
  });
});
