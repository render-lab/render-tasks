import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { getMessageImpl } from "../src/getMessage.js";
import { listMessagesImpl } from "../src/listMessages.js";

// Tier 2: opt-in live integration (ADR-0010). Guarded at declaration time, so
// this suite is skipped unless RUN_LIVE=1 with real TWILIO_ACCOUNT_SID /
// TWILIO_AUTH_TOKEN and a TWILIO_LIVE_MESSAGE_SID in the environment. It only
// reads: it never sends, cancels, replies, or starts/checks a verification.
describe.skipIf(!process.env.RUN_LIVE)("twilio live", () => {
  it("fetches a real message by SID through the default port", async () => {
    const messageSid = process.env.TWILIO_LIVE_MESSAGE_SID;
    if (!messageSid) {
      throw new Error("Set TWILIO_LIVE_MESSAGE_SID to run the live read test.");
    }
    const message = await getMessageImpl(fakeCtx(), { messageSid });
    expect(message.sid).toBe(messageSid);
  });

  it("lists one bounded page of messages", async () => {
    const page = await listMessagesImpl(fakeCtx(), { pageSize: 1 });
    expect(Array.isArray(page.messages)).toBe(true);
    expect(page.messages.length).toBeLessThanOrEqual(1);
  });
});
