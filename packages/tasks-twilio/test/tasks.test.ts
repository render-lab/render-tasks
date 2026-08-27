import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { sendMessageImpl } from "../src/sendMessage.js";
import { getMessageImpl } from "../src/getMessage.js";
import { listMessagesImpl } from "../src/listMessages.js";
import { awaitMessageDeliveryImpl } from "../src/awaitMessageDelivery.js";
import { cancelScheduledMessageImpl } from "../src/cancelScheduledMessage.js";
import { replyToConversationImpl } from "../src/replyToConversation.js";
import { listConversationMessagesImpl } from "../src/listConversationMessages.js";
import { startVerificationImpl } from "../src/startVerification.js";
import { checkVerificationImpl } from "../src/checkVerification.js";
import type { TwilioDeps, TwilioPort } from "../src/client.js";
import type {
  ConversationMessage,
  MessageStatus,
  TwilioMessage,
  Verification,
} from "../src/types.js";

const message: TwilioMessage = {
  sid: "SM1",
  from: "+15550001111",
  to: "+15550002222",
  body: "hi",
  status: "sent",
  direction: "outbound-api",
  errorCode: null,
  errorMessage: null,
  dateCreated: "2026-07-13T08:00:00.000Z",
  dateUpdated: "2026-07-13T08:01:00.000Z",
  dateSent: "2026-07-13T08:00:30.000Z",
  numSegments: "1",
  price: "-0.0075",
  priceUnit: "USD",
};

const conversationMessage: ConversationMessage = {
  sid: "IM1",
  conversationSid: "CH1",
  author: "agent",
  body: "reply",
  index: 3,
  createdAt: "2026-07-13T08:00:00.000Z",
};

const verification: Verification = {
  sid: "VE1",
  to: "+15550002222",
  channel: "sms",
  status: "pending",
  valid: false,
};

/** A fully typed fake port; override only the methods a test exercises. */
function stubPort(overrides: Partial<TwilioPort> = {}): TwilioPort {
  return {
    sendMessage: vi.fn(async () => message),
    getMessage: vi.fn(async () => message),
    listMessages: vi.fn(async () => ({ messages: [message], nextPageToken: "PAnext" })),
    cancelScheduledMessage: vi.fn(async () => ({ ...message, status: "canceled" as const })),
    replyToConversation: vi.fn(async () => conversationMessage),
    listConversationMessages: vi.fn(async () => ({
      messages: [conversationMessage],
      nextPageToken: "PBnext",
    })),
    startVerification: vi.fn(async () => verification),
    checkVerification: vi.fn(async () => ({
      ...verification,
      status: "approved" as const,
      valid: true,
    })),
    ...overrides,
  };
}

function deps(overrides: Partial<TwilioPort> = {}): TwilioDeps {
  return { twilio: stubPort(overrides), authToken: () => "token" };
}

function depsWithMessage(m: TwilioMessage): TwilioDeps {
  return deps({ getMessage: vi.fn(async () => m) });
}

describe("sendMessageImpl", () => {
  it("delegates the input to the port once and returns the mapped message", async () => {
    const sendMessage = vi.fn(async () => message);
    const d = deps({ sendMessage });
    const input = { to: "+15550002222", body: "hi", from: "+15550001111" };
    await expect(sendMessageImpl(fakeCtx(), input, d)).resolves.toEqual(message);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith(input);
  });

  it("passes scheduling inputs through to the port unchanged", async () => {
    const sendMessage = vi.fn(async () => ({ ...message, status: "scheduled" as const }));
    const d = deps({ sendMessage });
    const input = {
      to: "+15550002222",
      body: "hi",
      messagingServiceSid: "MG1",
      sendAt: "2026-07-13T09:00:00Z",
    };
    await sendMessageImpl(fakeCtx(), input, d);
    expect(sendMessage).toHaveBeenCalledWith(input);
  });
});

describe("getMessageImpl", () => {
  it("fetches by SID", async () => {
    const getMessage = vi.fn(async () => message);
    await expect(getMessageImpl(fakeCtx(), { messageSid: "SM1" }, deps({ getMessage }))).resolves.toEqual(
      message,
    );
    expect(getMessage).toHaveBeenCalledWith("SM1");
  });
});

describe("listMessagesImpl", () => {
  it("preserves the explicit next page token", async () => {
    const page = await listMessagesImpl(fakeCtx(), { pageSize: 50 }, deps());
    expect(page.messages).toHaveLength(1);
    expect(page.nextPageToken).toBe("PAnext");
  });
});

describe("awaitMessageDeliveryImpl", () => {
  it.each([
    ["sent", "sent"],
    ["sent", "delivered"],
    ["sent", "read"],
    ["delivered", "delivered"],
    ["delivered", "read"],
    ["read", "read"],
  ] as const)("accepts target %s at status %s", async (target, status) => {
    const d = depsWithMessage({ ...message, status });
    await expect(
      awaitMessageDeliveryImpl(fakeCtx(), { messageSid: "SM1", target }, d),
    ).resolves.toMatchObject({ sid: "SM1", status });
  });

  it.each(["accepted", "scheduled", "queued", "sending"] as const)(
    "re-polls pending status %s",
    async (status) => {
      const d = depsWithMessage({ ...message, status });
      await expect(
        awaitMessageDeliveryImpl(fakeCtx(), { messageSid: "SM1", target: "delivered" }, d),
      ).rejects.toThrow("waiting for delivered");
    },
  );

  it("re-polls when the status has not yet reached the target", async () => {
    const d = depsWithMessage({ ...message, status: "sent" });
    await expect(
      awaitMessageDeliveryImpl(fakeCtx(), { messageSid: "SM1", target: "read" }, d),
    ).rejects.toThrow("Twilio message SM1 is sent; waiting for read.");
  });

  it.each(["undelivered", "failed", "canceled"] as const)(
    "throws a terminal error with error details for status %s",
    async (status) => {
      const d = depsWithMessage({
        ...message,
        status,
        errorCode: 30008,
        errorMessage: "Unknown error",
      });
      await expect(
        awaitMessageDeliveryImpl(fakeCtx(), { messageSid: "SM1", target: "delivered" }, d),
      ).rejects.toThrow(/terminal status .*errorCode=30008.*errorMessage=Unknown error/);
    },
  );

  it("rejects inbound messages", async () => {
    const d = depsWithMessage({ ...message, status: "received" });
    await expect(
      awaitMessageDeliveryImpl(fakeCtx(), { messageSid: "SM1", target: "delivered" }, d),
    ).rejects.toThrow("inbound");
  });
});

describe("cancelScheduledMessageImpl", () => {
  it("returns canceled: true and the canceled message", async () => {
    const cancelScheduledMessage = vi.fn(async () => ({ ...message, status: "canceled" as const }));
    const result = await cancelScheduledMessageImpl(
      fakeCtx(),
      { messageSid: "SM1" },
      deps({ cancelScheduledMessage }),
    );
    expect(result).toEqual({
      message: { ...message, status: "canceled" },
      canceled: true,
    });
    expect(cancelScheduledMessage).toHaveBeenCalledWith("SM1");
  });
});

describe("replyToConversationImpl", () => {
  it("delegates once to the port", async () => {
    const replyToConversation = vi.fn(async () => conversationMessage);
    const input = { conversationSid: "CH1", author: "agent", body: "reply" };
    await expect(
      replyToConversationImpl(fakeCtx(), input, deps({ replyToConversation })),
    ).resolves.toEqual(conversationMessage);
    expect(replyToConversation).toHaveBeenCalledTimes(1);
    expect(replyToConversation).toHaveBeenCalledWith(input);
  });
});

describe("listConversationMessagesImpl", () => {
  it("preserves the explicit next page token", async () => {
    const page = await listConversationMessagesImpl(fakeCtx(), { conversationSid: "CH1" }, deps());
    expect(page.messages).toHaveLength(1);
    expect(page.nextPageToken).toBe("PBnext");
  });
});

describe("startVerificationImpl", () => {
  it("delegates once to the port", async () => {
    const startVerification = vi.fn(async () => verification);
    const input = { to: "+15550002222", channel: "sms" as const };
    await expect(
      startVerificationImpl(fakeCtx(), input, deps({ startVerification })),
    ).resolves.toEqual(verification);
    expect(startVerification).toHaveBeenCalledTimes(1);
    expect(startVerification).toHaveBeenCalledWith(input);
  });
});

describe("checkVerificationImpl", () => {
  it("delegates once and preserves the approved result", async () => {
    const checkVerification = vi.fn(async () => ({
      ...verification,
      status: "approved" as const,
      valid: true,
    }));
    const input = { to: "+15550002222", code: "123456" };
    const result = await checkVerificationImpl(fakeCtx(), input, deps({ checkVerification }));
    expect(result).toMatchObject({ status: "approved", valid: true });
    expect(checkVerification).toHaveBeenCalledTimes(1);
    expect(checkVerification).toHaveBeenCalledWith(input);
  });
});

// Type-level guard: the DTO status union is closed. If a status is added to the
// SDK mapping it must be added here too.
const _statuses: MessageStatus[] = [
  "accepted",
  "scheduled",
  "queued",
  "sending",
  "sent",
  "delivered",
  "read",
  "undelivered",
  "failed",
  "canceled",
  "receiving",
  "received",
];
void _statuses;
