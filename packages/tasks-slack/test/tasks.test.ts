import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { postMessageImpl } from "../src/postMessage.js";

describe("postMessageImpl", () => {
  it("delegates to the port and reports delivered=true", async () => {
    const post = vi.fn(async () => true);

    const res = await postMessageImpl(
      fakeCtx(),
      { text: "hello", channel: "#triage" },
      { slack: { post } },
    );

    expect(post).toHaveBeenCalledWith({
      text: "hello",
      username: undefined,
      channel: "#triage",
    });
    expect(res).toEqual({ delivered: true, channel: "#triage" });
  });

  it("routes to the Web API and returns ts when a channel + web port are present", async () => {
    const post = vi.fn(async () => true);
    const webPostMessage = vi.fn(async () => ({ channel: "C123", ts: "1700000000.000100" }));

    const res = await postMessageImpl(
      fakeCtx(),
      { text: "hello", channel: "C123" },
      { slack: { post }, web: { postMessage: webPostMessage } as never },
    );

    expect(webPostMessage).toHaveBeenCalledWith({ channel: "C123", text: "hello", blocks: undefined });
    expect(post).not.toHaveBeenCalled();
    expect(res).toEqual({ delivered: true, channel: "C123", ts: "1700000000.000100" });
  });

  it("forwards unfurl flags to the Web API port", async () => {
    const post = vi.fn(async () => true);
    const webPostMessage = vi.fn(async () => ({ channel: "C123", ts: "1.1" }));

    await postMessageImpl(
      fakeCtx(),
      { text: "hello", channel: "C123", unfurlLinks: false, unfurlMedia: false },
      { slack: { post }, web: { postMessage: webPostMessage } as never },
    );

    expect(webPostMessage).toHaveBeenCalledWith({
      channel: "C123",
      text: "hello",
      blocks: undefined,
      unfurlLinks: false,
      unfurlMedia: false,
    });
  });

  it("forwards unfurl flags to the webhook port", async () => {
    const post = vi.fn(async () => true);

    await postMessageImpl(
      fakeCtx(),
      { text: "hello", unfurlLinks: false },
      { slack: { post } },
    );

    expect(post).toHaveBeenCalledWith(
      expect.objectContaining({ unfurlLinks: false }),
    );
  });

  it("uses the webhook (no ts) when no web port is configured", async () => {
    const post = vi.fn(async () => true);
    const res = await postMessageImpl(fakeCtx(), { text: "hi", channel: "C1" }, { slack: { post } });
    expect(post).toHaveBeenCalled();
    expect(res.ts).toBeUndefined();
  });

  it("delegates Slack-native blocks and attachments to the port", async () => {
    const post = vi.fn(async () => true);

    await postMessageImpl(
      fakeCtx(),
      {
        text: "fallback",
        blocks: [{ type: "section", text: { type: "mrkdwn", text: "*Hello*" } }],
        attachments: [{ color: "warning", text: "legacy attachment" }],
      },
      { slack: { post } },
    );

    expect(post).toHaveBeenCalledWith({
      text: "fallback",
      username: undefined,
      channel: undefined,
      blocks: [{ type: "section", text: { type: "mrkdwn", text: "*Hello*" } }],
      attachments: [{ color: "warning", text: "legacy attachment" }],
    });
  });

  it("renders title, context, and markdown as Slack-native blocks", async () => {
    const post = vi.fn(async () => true);

    await postMessageImpl(
      fakeCtx(),
      {
        text: "Issue triage fallback",
        title: "Issue triage",
        context: ["Repo: render-lab/render-tasks", "Issues: 4", "Mode: dry-run"],
        markdown: "**Bugs**\n- #1: Broken task registration.",
      },
      { slack: { post } },
    );

    expect(post).toHaveBeenCalledWith({
      text: "Issue triage fallback",
      username: undefined,
      channel: undefined,
      blocks: [
        {
          type: "header",
          text: { type: "plain_text", text: "Issue triage" },
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: "*Repo:* render-lab/render-tasks  |  *Issues:* 4  |  *Mode:* dry-run",
            },
          ],
        },
        { type: "divider" },
        {
          type: "section",
          text: { type: "mrkdwn", text: "*Bugs*\n- #1: Broken task registration." },
        },
      ],
      attachments: undefined,
    });
  });

  it("reports delivered=false when the port falls back to console", async () => {
    const res = await postMessageImpl(
      fakeCtx(),
      { text: "hi" },
      { slack: { post: async () => false } },
    );
    expect(res).toEqual({ delivered: false, channel: undefined });
  });
});
