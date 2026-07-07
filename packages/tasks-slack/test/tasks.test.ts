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

  it("reports delivered=false when the port falls back to console", async () => {
    const res = await postMessageImpl(
      { text: "hi" },
      { slack: { post: async () => false } },
    );
    expect(res).toEqual({ delivered: false, channel: undefined });
  });
});
