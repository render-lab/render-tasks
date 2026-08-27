import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { awaitReplyImpl } from "../src/awaitReply.js";

describe("awaitReplyImpl", () => {
  it("throws 'no inbox configured' when deps.inbox is absent", async () => {
    await expect(
      awaitReplyImpl(
        fakeCtx(),
        { toAddress: "a@b.co", correlationId: "c1" },
        { email: { send: async () => ({ id: null, delivered: false }) } },
      ),
    ).rejects.toThrow(/No inbox configured/);
  });

  it("throws so the durable retry re-polls when no reply is found yet", async () => {
    const findReply = vi.fn(async () => null);
    await expect(
      awaitReplyImpl(
        fakeCtx(),
        { toAddress: "a@b.co", correlationId: "c1" },
        {
          email: { send: async () => ({ id: null, delivered: false }) },
          inbox: { findReply },
        },
      ),
    ).rejects.toThrow(/no reply yet/);
    expect(findReply).toHaveBeenCalledWith({
      toAddress: "a@b.co",
      correlationId: "c1",
      sinceISO: undefined,
    });
  });

  it("returns the reply when the inbox finds one", async () => {
    const reply = {
      from: "human@b.co",
      text: "yes, approved",
      receivedAt: "2026-07-08T00:00:00.000Z",
    };
    const res = await awaitReplyImpl(
      fakeCtx(),
      { toAddress: "a@b.co", correlationId: "c1", sinceISO: "2026-07-07T00:00:00.000Z" },
      {
        email: { send: async () => ({ id: null, delivered: false }) },
        inbox: { findReply: async () => reply },
      },
    );

    expect(res).toEqual({
      replied: true,
      from: "human@b.co",
      text: "yes, approved",
      receivedAt: "2026-07-08T00:00:00.000Z",
    });
  });
});
