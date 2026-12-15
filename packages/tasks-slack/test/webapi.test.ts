import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { webApiPort } from "../src/client.js";
import { openThreadImpl } from "../src/openThread.js";
import { updateMessageImpl } from "../src/updateMessage.js";
import { awaitReactionImpl } from "../src/awaitReaction.js";
import { uploadFileImpl } from "../src/uploadFile.js";
import { awaitReplyImpl } from "../src/awaitReply.js";
import { addReactionImpl } from "../src/addReaction.js";
import { scheduleMessageImpl } from "../src/scheduleMessage.js";
import { listChannelHistoryImpl } from "../src/listChannelHistory.js";
import { getPermalinkImpl } from "../src/getPermalink.js";

describe("openThreadImpl", () => {
  it("delegates to the Web API port and returns a thread ref", async () => {
    const postThreaded = vi.fn(async () => ({ channel: "C1", ts: "1.1" }));
    const web = { postThreaded } as any;

    const res = await openThreadImpl(
      fakeCtx(),
      { channel: "C1", text: "Deploy?" },
      { slack: { post: async () => true }, web },
    );

    expect(postThreaded).toHaveBeenCalledWith({ channel: "C1", text: "Deploy?" });
    expect(res).toEqual({ channel: "C1", ts: "1.1" });
  });
});

describe("updateMessageImpl", () => {
  it("delegates the edit to the Web API port", async () => {
    const update = vi.fn(async () => ({ channel: "C1", ts: "1.1" }));
    const web = { update } as any;

    const res = await updateMessageImpl(
      fakeCtx(),
      { channel: "C1", ts: "1.1", text: "Approved" },
      { slack: { post: async () => true }, web },
    );

    expect(update).toHaveBeenCalledWith({
      channel: "C1",
      ts: "1.1",
      text: "Approved",
      blocks: undefined,
    });
    expect(res).toEqual({ channel: "C1", ts: "1.1" });
  });
});

describe("awaitReactionImpl", () => {
  it("throws (to retry) when no matching reaction is present yet", async () => {
    const web = {
      getReactions: vi.fn(async () => [] as Array<{ name: string; users: string[] }>),
    } as any;
    await expect(
      awaitReactionImpl(
        fakeCtx(),
        { channel: "C1", ts: "1.1", emoji: "white_check_mark" },
        { slack: { post: async () => true }, web },
      ),
    ).rejects.toThrow(/no .*reaction/i);
  });

  it("returns the reaction when a matching emoji is present", async () => {
    const web = {
      getReactions: vi.fn(async () => [
        { name: "white_check_mark", users: ["U1"] },
      ]),
    } as any;
    const res = await awaitReactionImpl(
      fakeCtx(),
      { channel: "C1", ts: "1.1", emoji: "white_check_mark" },
      { slack: { post: async () => true }, web },
    );
    expect(res).toEqual({
      channel: "C1",
      ts: "1.1",
      emoji: "white_check_mark",
      users: ["U1"],
    });
  });

  it("resolves on any reaction when no emoji is specified", async () => {
    const web = {
      getReactions: vi.fn(async () => [{ name: "eyes", users: ["U2"] }]),
    } as any;
    const res = await awaitReactionImpl(
      fakeCtx(),
      { channel: "C1", ts: "1.1" },
      { slack: { post: async () => true }, web },
    );
    expect(res.emoji).toBe("eyes");
    expect(res.users).toEqual(["U2"]);
  });
});

describe("uploadFileImpl", () => {
  it("delegates the upload to the Web API port", async () => {
    const uploadFile = vi.fn(async () => ({
      fileId: "F1",
      permalink: "https://files.slack/F1",
    }));
    const web = { uploadFile } as any;

    const res = await uploadFileImpl(
      fakeCtx(),
      { channel: "C1", filename: "log.txt", content: "boom", title: "Crash" },
      { slack: { post: async () => true }, web },
    );

    expect(uploadFile).toHaveBeenCalledWith({
      channel: "C1",
      filename: "log.txt",
      content: "boom",
      title: "Crash",
      threadTs: undefined,
    });
    expect(res).toEqual({ fileId: "F1", permalink: "https://files.slack/F1" });
  });
});

describe("awaitReplyImpl", () => {
  it("throws (to retry) when no reply is present yet", async () => {
    const web = {
      getThreadReplies: vi.fn(async () => [] as Array<{
        user: string;
        text: string;
        ts: string;
      }>),
    } as any;
    await expect(
      awaitReplyImpl(
        fakeCtx(),
        { channel: "C1", threadTs: "1.1" },
        { slack: { post: async () => true }, web },
      ),
    ).rejects.toThrow(/no reply/i);
  });

  it("returns the first reply when one appears", async () => {
    const web = {
      getThreadReplies: vi.fn(async () => [
        { user: "U1", text: "ship it", ts: "1.2" },
      ]),
    } as any;
    const res = await awaitReplyImpl(
      fakeCtx(),
      { channel: "C1", threadTs: "1.1" },
      { slack: { post: async () => true }, web },
    );
    expect(web.getThreadReplies).toHaveBeenCalledWith("C1", "1.1");
    expect(res).toEqual({
      channel: "C1",
      threadTs: "1.1",
      user: "U1",
      text: "ship it",
      ts: "1.2",
    });
  });
});

describe("addReactionImpl", () => {
  it("delegates the reaction to the Web API port", async () => {
    const addReaction = vi.fn(async () => ({ ok: true as const }));
    const web = { addReaction } as any;

    const res = await addReactionImpl(
      fakeCtx(),
      { channel: "C1", ts: "1.1", emoji: "white_check_mark" },
      { slack: { post: async () => true }, web },
    );

    expect(addReaction).toHaveBeenCalledWith({
      channel: "C1",
      ts: "1.1",
      emoji: "white_check_mark",
    });
    expect(res).toEqual({ ok: true });
  });
});

describe("scheduleMessageImpl", () => {
  it("delegates the schedule to the Web API port and returns the DTO", async () => {
    const scheduleMessage = vi.fn(async () => ({
      scheduledMessageId: "Q1",
      channel: "C1",
      postAt: 1_800_000_000,
    }));
    const web = { scheduleMessage } as any;

    const res = await scheduleMessageImpl(
      fakeCtx(),
      { channel: "C1", text: "reminder", postAt: 1_800_000_000 },
      { slack: { post: async () => true }, web },
    );

    expect(scheduleMessage).toHaveBeenCalledWith({
      channel: "C1",
      text: "reminder",
      postAt: 1_800_000_000,
    });
    expect(res).toEqual({
      scheduledMessageId: "Q1",
      channel: "C1",
      postAt: 1_800_000_000,
    });
  });
});

describe("listChannelHistoryImpl", () => {
  it("delegates to the Web API port and returns the messages", async () => {
    const getChannelHistory = vi.fn(async () => [
      { ts: "1.2", user: "U1", text: "hi" },
    ]);
    const web = { getChannelHistory } as any;

    const res = await listChannelHistoryImpl(
      fakeCtx(),
      { channel: "C1", limit: 5 },
      { slack: { post: async () => true }, web },
    );

    expect(getChannelHistory).toHaveBeenCalledWith("C1", 5);
    expect(res).toEqual([{ ts: "1.2", user: "U1", text: "hi" }]);
  });
});

describe("getPermalinkImpl", () => {
  it("delegates to the Web API port and returns the permalink", async () => {
    const getPermalink = vi.fn(async () => ({
      permalink: "https://slack/archives/C1/p1",
    }));
    const web = { getPermalink } as any;

    const res = await getPermalinkImpl(
      fakeCtx(),
      { channel: "C1", ts: "1.1" },
      { slack: { post: async () => true }, web },
    );

    expect(getPermalink).toHaveBeenCalledWith("C1", "1.1");
    expect(res).toEqual({ permalink: "https://slack/archives/C1/p1" });
  });
});

describe("webApiPort", () => {
  it("throws a clear error on first call when SLACK_BOT_TOKEN is unset", async () => {
    const port = webApiPort({ env: {} });
    await expect(port.postThreaded({ channel: "C1", text: "hi" })).rejects.toThrow(
      /SLACK_BOT_TOKEN is required/,
    );
  });

  it("posts a threaded message and maps the response to a thread ref", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({ ok: true, channel: "C1", ts: "1.5" }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    const ref = await port.postThreaded({ channel: "C1", text: "hi" });

    expect(ref).toEqual({ channel: "C1", ts: "1.5" });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://slack.com/api/chat.postMessage",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ authorization: "Bearer xoxb-1" }),
      }),
    );
  });

  it("sends unfurl_links/unfurl_media only when the flags are set", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({ ok: true, channel: "C1", ts: "1.5" }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    await port.postMessage({ channel: "C1", text: "hi", unfurlLinks: false, unfurlMedia: false });
    await port.postMessage({ channel: "C1", text: "hi" });

    expect(JSON.parse(fetchImpl.mock.calls[0]![1].body)).toEqual({
      channel: "C1",
      text: "hi",
      unfurl_links: false,
      unfurl_media: false,
    });
    expect(JSON.parse(fetchImpl.mock.calls[1]![1].body)).toEqual({
      channel: "C1",
      text: "hi",
    });
  });

  it("throws on an { ok: false } Web API response so the durable retry fires", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({ ok: false, error: "channel_not_found" }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    await expect(port.postThreaded({ channel: "C1", text: "hi" })).rejects.toThrow(
      /channel_not_found/,
    );
  });

  it("maps reactions.get to name/users entries", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        ok: true,
        message: { reactions: [{ name: "white_check_mark", users: ["U1", "U2"], count: 2 }] },
      }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    const reactions = await port.getReactions("C1", "1.1");

    expect(reactions).toEqual([{ name: "white_check_mark", users: ["U1", "U2"] }]);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://slack.com/api/reactions.get?channel=C1&timestamp=1.1&full=true",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("maps conversations.replies to replies, excluding the parent", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        ok: true,
        messages: [
          { user: "U0", text: "Deploy?", ts: "1.1" },
          { user: "U1", text: "yes", ts: "1.2" },
        ],
      }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    const replies = await port.getThreadReplies("C1", "1.1");

    expect(replies).toEqual([{ user: "U1", text: "yes", ts: "1.2" }]);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://slack.com/api/conversations.replies?channel=C1&ts=1.1",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("adds a reaction via reactions.add and returns ok", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({ ok: true }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    const res = await port.addReaction({
      channel: "C1",
      ts: "1.1",
      emoji: "eyes",
    });

    expect(res).toEqual({ ok: true });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://slack.com/api/reactions.add",
      expect.objectContaining({
        body: JSON.stringify({ channel: "C1", timestamp: "1.1", name: "eyes" }),
      }),
    );
  });

  it("maps chat.scheduleMessage to a schedule DTO", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        ok: true,
        scheduled_message_id: "Q1",
        channel: "C1",
        post_at: 1_800_000_000,
      }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    const res = await port.scheduleMessage({
      channel: "C1",
      text: "later",
      postAt: 1_800_000_000,
    });

    expect(res).toEqual({
      scheduledMessageId: "Q1",
      channel: "C1",
      postAt: 1_800_000_000,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://slack.com/api/chat.scheduleMessage",
      expect.objectContaining({
        body: JSON.stringify({
          channel: "C1",
          text: "later",
          post_at: 1_800_000_000,
        }),
      }),
    );
  });

  it("maps conversations.history to ts/user/text entries", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        ok: true,
        messages: [
          { ts: "1.2", user: "U1", text: "hello", extra: "ignored" },
          { ts: "1.1", user: "U0", text: "hi" },
        ],
      }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    const history = await port.getChannelHistory("C1", 2);

    expect(history).toEqual([
      { ts: "1.2", user: "U1", text: "hello" },
      { ts: "1.1", user: "U0", text: "hi" },
    ]);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://slack.com/api/conversations.history?channel=C1&limit=2",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("maps chat.getPermalink to a permalink DTO", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        ok: true,
        permalink: "https://slack/archives/C1/p1",
      }),
    }));
    const port = webApiPort({ env: { SLACK_BOT_TOKEN: "xoxb-1" }, fetchImpl });

    const res = await port.getPermalink("C1", "1.1");

    expect(res).toEqual({ permalink: "https://slack/archives/C1/p1" });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://slack.com/api/chat.getPermalink?channel=C1&message_ts=1.1",
      expect.objectContaining({ method: "GET" }),
    );
  });
});
