import { describe, expect, it, vi } from "vitest";
import { webhookPort } from "../src/client.js";

type FetchResult = { ok: boolean; status: number; text(): Promise<string> };

describe("webhookPort", () => {
  it("falls back to console and returns false when no webhook is configured", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const port = webhookPort({ env: {} });

    const delivered = await port.post({ text: "hi", channel: "#triage" });

    expect(delivered).toBe(false);
    expect(log).toHaveBeenCalledWith("[slack #triage] hi");
    log.mockRestore();
  });

  it("POSTs to the webhook and returns true on success", async () => {
    const fetchImpl = vi.fn(
      async (
        _url: string,
        _init: { method: string; headers: Record<string, string>; body: string },
      ): Promise<FetchResult> => ({ ok: true, status: 200, text: async () => "ok" }),
    );
    const port = webhookPort({
      env: { SLACK_WEBHOOK_URL: "https://hooks.example/x" },
      fetchImpl,
    });

    const delivered = await port.post({ text: "hi", username: "bot" });

    expect(delivered).toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://hooks.example/x",
      expect.objectContaining({ method: "POST" }),
    );
    expect(JSON.parse(fetchImpl.mock.calls[0]![1].body)).toEqual({
      text: "hi",
      username: "bot",
    });
  });

  it("passes Slack-native blocks and attachments through to the webhook", async () => {
    const fetchImpl = vi.fn(
      async (
        _url: string,
        _init: { method: string; headers: Record<string, string>; body: string },
      ): Promise<FetchResult> => ({ ok: true, status: 200, text: async () => "ok" }),
    );
    const port = webhookPort({
      env: { SLACK_WEBHOOK_URL: "https://hooks.example/x" },
      fetchImpl,
    });

    const delivered = await port.post({
      text: "Issue triage fallback",
      blocks: [
        { type: "header", text: { type: "plain_text", text: "Issue triage" } },
        { type: "section", text: { type: "mrkdwn", text: "*Bug* fixed" } },
      ],
      attachments: [{ color: "good", text: "Fallback attachment" }],
    });

    expect(delivered).toBe(true);
    expect(JSON.parse(fetchImpl.mock.calls[0]![1].body)).toEqual({
      text: "Issue triage fallback",
      blocks: [
        { type: "header", text: { type: "plain_text", text: "Issue triage" } },
        { type: "section", text: { type: "mrkdwn", text: "*Bug* fixed" } },
      ],
      attachments: [{ color: "good", text: "Fallback attachment" }],
    });
  });

  it("sends unfurl_links/unfurl_media only when the flags are set", async () => {
    const fetchImpl = vi.fn(
      async (
        _url: string,
        _init: { method: string; headers: Record<string, string>; body: string },
      ): Promise<FetchResult> => ({ ok: true, status: 200, text: async () => "ok" }),
    );
    const port = webhookPort({
      env: { SLACK_WEBHOOK_URL: "https://hooks.example/x" },
      fetchImpl,
    });

    await port.post({ text: "hi", unfurlLinks: false, unfurlMedia: false });
    await port.post({ text: "hi" });

    expect(JSON.parse(fetchImpl.mock.calls[0]![1].body)).toEqual({
      text: "hi",
      unfurl_links: false,
      unfurl_media: false,
    });
    expect(JSON.parse(fetchImpl.mock.calls[1]![1].body)).toEqual({ text: "hi" });
  });

  it("throws on a non-ok response so the durable task retry kicks in", async () => {
    const fetchImpl = vi.fn(
      async (): Promise<FetchResult> => ({
        ok: false,
        status: 500,
        text: async () => "nope",
      }),
    );
    const port = webhookPort({
      env: { SLACK_WEBHOOK_URL: "https://hooks.example/x" },
      fetchImpl,
    });

    await expect(port.post({ text: "hi" })).rejects.toThrow(/Slack webhook failed: 500/);
  });
});
