import { describe, expect, it } from "vitest";
import { rerankImpl } from "../src/rerank.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";

const reply =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

const documents = ["cats are mammals", "the sky is blue", "kittens are baby cats"];

describe("rerankImpl", () => {
  it("orders documents from the model's ranking", async () => {
    const res = await rerankImpl(
      { query: "felines", documents },
      { chat: reply('{"ranked":[{"index":2,"score":0.9},{"index":0,"score":0.8},{"index":1,"score":0.1}]}') },
    );
    expect(res.ranked.map((r) => r.index)).toEqual([2, 0, 1]);
    expect(res.ranked[0]?.score).toBe(0.9);
    expect(res.model).toBe("test/model");
  });

  it("drops out-of-range and duplicate indices", async () => {
    const res = await rerankImpl(
      { query: "q", documents },
      { chat: reply('{"ranked":[{"index":0,"score":0.5},{"index":9,"score":0.9},{"index":0,"score":0.4}]}') },
    );
    expect(res.ranked.map((r) => r.index)).toEqual([0]);
  });

  it("clamps scores into [0, 1]", async () => {
    const res = await rerankImpl(
      { query: "q", documents },
      { chat: reply('{"ranked":[{"index":0,"score":5},{"index":1,"score":-2}]}') },
    );
    expect(res.ranked[0]?.score).toBe(1);
    expect(res.ranked[1]?.score).toBe(0);
  });

  it("respects topN", async () => {
    const res = await rerankImpl(
      { query: "q", documents, topN: 2 },
      { chat: reply('{"ranked":[{"index":0,"score":0.9},{"index":1,"score":0.5},{"index":2,"score":0.1}]}') },
    );
    expect(res.ranked).toHaveLength(2);
  });

  it("returns an empty ranking when the model returns non-JSON", async () => {
    const res = await rerankImpl(
      { query: "q", documents },
      { chat: reply("no ranking here") },
    );
    expect(res.ranked).toEqual([]);
  });

  it("carries the query and documents into the prompt", async () => {
    let seen = "";
    await rerankImpl(
      { query: "my query", documents },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          seen = req.messages[0]?.content ?? "";
          return { text: '{"ranked":[]}', model: "m", provider: "anthropic" };
        },
      },
    );
    expect(seen).toContain("my query");
    expect(seen).toContain("cats are mammals");
  });
});
