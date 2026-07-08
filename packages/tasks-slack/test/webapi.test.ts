import { describe, expect, it, vi } from "vitest";
import { webApiPort } from "../src/client.js";
import { openThreadImpl } from "../src/openThread.js";
import { updateMessageImpl } from "../src/updateMessage.js";
import { awaitReactionImpl } from "../src/awaitReaction.js";
import { uploadFileImpl } from "../src/uploadFile.js";

describe("openThreadImpl", () => {
  it("delegates to the Web API port and returns a thread ref", async () => {
    const postThreaded = vi.fn(async () => ({ channel: "C1", ts: "1.1" }));
    const web = { postThreaded } as any;

    const res = await openThreadImpl(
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
  });
});
