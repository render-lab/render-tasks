import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import type { DiscordPort } from "../src/client.js";
import { awaitButtonImpl } from "../src/awaitButton.js";
import { createThreadImpl } from "../src/createThread.js";
import { postMessageImpl } from "../src/postMessage.js";
import { editMessageImpl } from "../src/editMessage.js";
import { addReactionImpl } from "../src/addReaction.js";
import { awaitReactionImpl } from "../src/awaitReaction.js";
import { createWebhookMessageImpl } from "../src/createWebhookMessage.js";
import { listMessagesImpl } from "../src/listMessages.js";

/** A complete fake DiscordPort; override just the method under test. */
function fakeDiscord(overrides: Partial<DiscordPort> = {}): DiscordPort {
  return {
    postMessage: async () => ({ id: "x" }),
    createThread: async () => ({ id: "t" }),
    editMessage: async () => ({ id: "x" }),
    addReaction: async () => {},
    getReactionUsers: async () => [],
    postWebhook: async () => {},
    listMessages: async () => [],
    ...overrides,
  };
}

describe("awaitButtonImpl", () => {
  it("throws 'no interaction source' when deps.interactions is absent", async () => {
    await expect(
      awaitButtonImpl(fakeCtx(), { messageId: "m1" }, { discord: fakeDiscord() }),
    ).rejects.toThrow(/no interaction source/);
  });

  it("throws so the durable retry re-polls when no click is found yet", async () => {
    const findClick = vi.fn(async () => null);
    await expect(
      awaitButtonImpl(
        fakeCtx(),
        { messageId: "m1", customId: "approve" },
        { discord: fakeDiscord(), interactions: { findClick } },
      ),
    ).rejects.toThrow(/no click yet/);
    expect(findClick).toHaveBeenCalledWith("m1", "approve");
  });

  it("returns the click when the interaction store finds one", async () => {
    const res = await awaitButtonImpl(
      fakeCtx(),
      { messageId: "m1", customId: "approve" },
      {
        discord: fakeDiscord(),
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
      fakeCtx(),
      {
        channelId: "c1",
        content: "hello",
        components: [{ type: 1, components: [{ type: 2, custom_id: "approve" }] }],
      },
      { discord: fakeDiscord({ postMessage }) },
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
      fakeCtx(),
      { channelId: "c1", name: "incident", messageId: "m1" },
      { discord: fakeDiscord({ createThread }) },
    );
    expect(createThread).toHaveBeenCalledWith("c1", "incident", "m1");
    expect(res).toEqual({ threadId: "thread1" });
  });
});

describe("editMessageImpl", () => {
  it("delegates to the port and maps to the edited id", async () => {
    const editMessage = vi.fn(async () => ({ id: "m1" }));
    const res = await editMessageImpl(
      fakeCtx(),
      {
        channelId: "c1",
        messageId: "m1",
        content: "updated",
        components: [{ type: 1, components: [] }],
      },
      { discord: fakeDiscord({ editMessage }) },
    );
    expect(editMessage).toHaveBeenCalledWith("c1", "m1", "updated", [
      { type: 1, components: [] },
    ]);
    expect(res).toEqual({ id: "m1" });
  });
});

describe("addReactionImpl", () => {
  it("delegates to the port and returns ok", async () => {
    const addReaction = vi.fn(async () => {});
    const res = await addReactionImpl(
      fakeCtx(),
      { channelId: "c1", messageId: "m1", emoji: "✅" },
      { discord: fakeDiscord({ addReaction }) },
    );
    expect(addReaction).toHaveBeenCalledWith("c1", "m1", "✅");
    expect(res).toEqual({ ok: true });
  });
});

describe("awaitReactionImpl", () => {
  it("throws so the durable retry re-polls when no reaction is present yet", async () => {
    const getReactionUsers = vi.fn(async () => []);
    await expect(
      awaitReactionImpl(
        fakeCtx(),
        { channelId: "c1", messageId: "m1", emoji: "✅" },
        { discord: fakeDiscord({ getReactionUsers }) },
      ),
    ).rejects.toThrow(/no ✅ reaction yet/);
    expect(getReactionUsers).toHaveBeenCalledWith("c1", "m1", "✅");
  });

  it("throws when the awaited userId has not reacted yet", async () => {
    await expect(
      awaitReactionImpl(
        fakeCtx(),
        { channelId: "c1", messageId: "m1", emoji: "✅", userId: "u1" },
        { discord: fakeDiscord({ getReactionUsers: async () => [{ id: "u2" }] }) },
      ),
    ).rejects.toThrow(/from u1/);
  });

  it("returns the first reactor when no userId is required", async () => {
    const res = await awaitReactionImpl(
      fakeCtx(),
      { channelId: "c1", messageId: "m1", emoji: "✅" },
      { discord: fakeDiscord({ getReactionUsers: async () => [{ id: "u7" }] }) },
    );
    expect(res).toEqual({ reacted: true, userId: "u7" });
  });

  it("resolves for a specific userId once they have reacted", async () => {
    const res = await awaitReactionImpl(
      fakeCtx(),
      { channelId: "c1", messageId: "m1", emoji: "✅", userId: "u1" },
      {
        discord: fakeDiscord({
          getReactionUsers: async () => [{ id: "u2" }, { id: "u1" }],
        }),
      },
    );
    expect(res).toEqual({ reacted: true, userId: "u1" });
  });
});

describe("createWebhookMessageImpl", () => {
  it("posts to the webhook URL and returns ok", async () => {
    const postWebhook = vi.fn(async () => {});
    const res = await createWebhookMessageImpl(
      fakeCtx(),
      {
        webhookUrl: "https://discord.com/api/webhooks/1/abc",
        content: "hi",
        username: "Bot",
      },
      { discord: fakeDiscord({ postWebhook }) },
    );
    expect(postWebhook).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/1/abc",
      { content: "hi", username: "Bot" },
    );
    expect(res).toEqual({ ok: true });
  });

  it("omits username when not provided", async () => {
    const postWebhook = vi.fn(async () => {});
    await createWebhookMessageImpl(
      fakeCtx(),
      { webhookUrl: "https://discord.com/api/webhooks/1/abc", content: "hi" },
      { discord: fakeDiscord({ postWebhook }) },
    );
    expect(postWebhook).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/1/abc",
      { content: "hi" },
    );
  });
});

describe("listMessagesImpl", () => {
  it("delegates to the port and returns the mapped messages", async () => {
    const listMessages = vi.fn(async () => [
      { id: "m1", authorId: "u1", content: "hello", timestamp: "2026-01-01T00:00:00Z" },
    ]);
    const res = await listMessagesImpl(
      fakeCtx(),
      { channelId: "c1", limit: 10 },
      { discord: fakeDiscord({ listMessages }) },
    );
    expect(listMessages).toHaveBeenCalledWith("c1", 10);
    expect(res).toEqual([
      { id: "m1", authorId: "u1", content: "hello", timestamp: "2026-01-01T00:00:00Z" },
    ]);
  });
});
