import { describe, expect, it, vi } from "vitest";
import { postMessageImpl } from "../src/postMessage.js";

describe("postMessageImpl", () => {
  it("delegates to the port and reports delivered=true", async () => {
    const post = vi.fn(async () => true);

    const res = await postMessageImpl(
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

  it("delegates Slack-native blocks and attachments to the port", async () => {
    const post = vi.fn(async () => true);

    await postMessageImpl(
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
      { text: "hi" },
      { slack: { post: async () => false } },
    );
    expect(res).toEqual({ delivered: false, channel: undefined });
  });
});
