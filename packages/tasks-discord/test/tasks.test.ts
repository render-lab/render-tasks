import { describe, expect, it, vi } from "vitest";
import { awaitButtonImpl } from "../src/awaitButton.js";
import { createThreadImpl } from "../src/createThread.js";
import { postMessageImpl } from "../src/postMessage.js";

describe("awaitButtonImpl", () => {
  it("throws 'no interaction source' when deps.interactions is absent", async () => {
    await expect(
      awaitButtonImpl(
        { messageId: "m1" },
        {
          discord: {
            postMessage: async () => ({ id: "x" }),
            createThread: async () => ({ id: "t" }),
          },
        },
      ),
    ).rejects.toThrow(/no interaction source/);
  });

  it("throws so the durable retry re-polls when no click is found yet", async () => {
    const findClick = vi.fn(async () => null);
    await expect(
      awaitButtonImpl(
        { messageId: "m1", customId: "approve" },
        {
          discord: {
            postMessage: async () => ({ id: "x" }),
            createThread: async () => ({ id: "t" }),
          },
          interactions: { findClick },
        },
      ),
    ).rejects.toThrow(/no click yet/);
    expect(findClick).toHaveBeenCalledWith("m1", "approve");
  });

  it("returns the click when the interaction store finds one", async () => {
    const res = await awaitButtonImpl(
      { messageId: "m1", customId: "approve" },
      {
        discord: {
          postMessage: async () => ({ id: "x" }),
          createThread: async () => ({ id: "t" }),
        },
        interactions: {
          findClick: async () => ({ userId: "u42", customId: "approve" }),
        },
      },
    );
    expect(res).toEqual({ clicked: true, userId: "u42", customId: "approve" });
  });
});

describe("postMessageImpl", () => {
  it("delegates to the port and maps to a MessageRef", async () => {
    const postMessage = vi.fn(async () => ({ id: "msg1" }));
    const res = await postMessageImpl(
      {
        channelId: "c1",
        content: "hello",
        components: [{ type: 1, components: [{ type: 2, custom_id: "approve" }] }],
      },
      {
        discord: {
          postMessage,
          createThread: async () => ({ id: "t" }),
        },
      },
    );
    expect(postMessage).toHaveBeenCalledWith("c1", "hello", [
      { type: 1, components: [{ type: 2, custom_id: "approve" }] },
    ]);
    expect(res).toEqual({ messageId: "msg1", channelId: "c1" });
  });
});

describe("createThreadImpl", () => {
  it("delegates to the port and maps to a ThreadRef", async () => {
    const createThread = vi.fn(async () => ({ id: "thread1" }));
    const res = await createThreadImpl(
      { channelId: "c1", name: "incident", messageId: "m1" },
      {
        discord: {
          postMessage: async () => ({ id: "x" }),
          createThread,
        },
      },
    );
    expect(createThread).toHaveBeenCalledWith("c1", "incident", "m1");
    expect(res).toEqual({ threadId: "thread1" });
  });
});
