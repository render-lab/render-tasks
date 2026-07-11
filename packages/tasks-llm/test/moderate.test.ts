import { describe, expect, it } from "vitest";
import { moderateImpl } from "../src/moderate.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";

const reply =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

describe("moderateImpl", () => {
  it("flags text when the model returns a matching category", async () => {
    const res = await moderateImpl(
      { text: "some abusive message" },
      { chat: reply('{"categories":["harassment"],"reasoning":"targets a person"}') },
    );
    expect(res.flagged).toBe(true);
    expect(res.categories).toEqual(["harassment"]);
    expect(res.reasoning).toBe("targets a person");
    expect(res.model).toBe("test/model");
  });

  it("is not flagged when no category matches", async () => {
    const res = await moderateImpl(
      { text: "hello there" },
      { chat: reply('{"categories":[]}') },
    );
    expect(res.flagged).toBe(false);
    expect(res.categories).toEqual([]);
  });

  it("drops categories outside the requested set", async () => {
    const res = await moderateImpl(
      { text: "x", categories: ["spam"] },
      { chat: reply('{"categories":["spam","made-up"]}') },
    );
    expect(res.categories).toEqual(["spam"]);
  });

  it("carries the custom categories into the prompt", async () => {
    let seen = "";
    await moderateImpl(
      { text: "body", categories: ["phishing", "malware"] },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          seen = req.messages[0]?.content ?? "";
          return { text: '{"categories":[]}', model: "m", provider: "anthropic" };
        },
      },
    );
    expect(seen).toContain("phishing");
    expect(seen).toContain("malware");
  });
});
