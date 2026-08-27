import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { rerankImpl } from "../src/rerank.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";
import type { CostLedgerPort } from "../src/costLedger.js";

const reply =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

const replyWithUsage =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
    usage: { inputTokens: 100, outputTokens: 20 },
  });

function memLedger() {
  const pushed: Array<[string, string[]]> = [];
  const port: CostLedgerPort = {
    listPush: async (key, values) => {
      pushed.push([key, values]);
      return pushed.length;
    },
    listRange: async () => [],
    del: async () => 0,
  };
  return { port, pushed };
}

const documents = ["cats are mammals", "the sky is blue", "kittens are baby cats"];

describe("rerankImpl", () => {
  it("orders documents from the model's ranking", async () => {
    const res = await rerankImpl(
      fakeCtx(),
      { query: "felines", documents },
      { chat: reply('{"ranked":[{"index":2,"score":0.9},{"index":0,"score":0.8},{"index":1,"score":0.1}]}') },
    );
    expect(res.ranked.map((r) => r.index)).toEqual([2, 0, 1]);
    expect(res.ranked[0]?.score).toBe(0.9);
    expect(res.model).toBe("test/model");
  });

  it("drops out-of-range and duplicate indices", async () => {
    const res = await rerankImpl(
      fakeCtx(),
      { query: "q", documents },
      { chat: reply('{"ranked":[{"index":0,"score":0.5},{"index":9,"score":0.9},{"index":0,"score":0.4}]}') },
    );
    expect(res.ranked.map((r) => r.index)).toEqual([0]);
  });

  it("clamps scores into [0, 1]", async () => {
    const res = await rerankImpl(
      fakeCtx(),
      { query: "q", documents },
      { chat: reply('{"ranked":[{"index":0,"score":5},{"index":1,"score":-2}]}') },
    );
    expect(res.ranked[0]?.score).toBe(1);
    expect(res.ranked[1]?.score).toBe(0);
  });

  it("respects topN", async () => {
    const res = await rerankImpl(
      fakeCtx(),
      { query: "q", documents, topN: 2 },
      { chat: reply('{"ranked":[{"index":0,"score":0.9},{"index":1,"score":0.5},{"index":2,"score":0.1}]}') },
    );
    expect(res.ranked).toHaveLength(2);
  });

  it("returns an empty ranking when the model returns non-JSON", async () => {
    const res = await rerankImpl(
      fakeCtx(),
      { query: "q", documents },
      { chat: reply("no ranking here") },
    );
    expect(res.ranked).toEqual([]);
  });

  it("carries the query and documents into the prompt", async () => {
    let seen = "";
    await rerankImpl(
      fakeCtx(),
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

  it("returns usage from the provider", async () => {
    const res = await rerankImpl(
      fakeCtx(),
      { query: "q", documents, model: "anthropic/claude-opus-4-8" },
      { chat: replyWithUsage('{"ranked":[{"index":0,"score":0.9}]}') },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await rerankImpl(
      fakeCtx(),
      { query: "q", documents, model: "anthropic/claude-opus-4-8", ledger: "L1" },
      {
        chat: replyWithUsage('{"ranked":[{"index":0,"score":0.9}]}'),
        costLedger: port,
      },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.rerank");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });
});
