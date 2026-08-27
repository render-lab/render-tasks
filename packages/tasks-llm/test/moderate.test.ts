import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { moderateImpl } from "../src/moderate.js";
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

describe("moderateImpl", () => {
  it("flags text when the model returns a matching category", async () => {
    const res = await moderateImpl(
      fakeCtx(),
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
      fakeCtx(),
      { text: "hello there" },
      { chat: reply('{"categories":[]}') },
    );
    expect(res.flagged).toBe(false);
    expect(res.categories).toEqual([]);
  });

  it("drops categories outside the requested set", async () => {
    const res = await moderateImpl(
      fakeCtx(),
      { text: "x", categories: ["spam"] },
      { chat: reply('{"categories":["spam","made-up"]}') },
    );
    expect(res.categories).toEqual(["spam"]);
  });

  it("carries the custom categories into the prompt", async () => {
    let seen = "";
    await moderateImpl(
      fakeCtx(),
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

  it("returns usage from the provider", async () => {
    const res = await moderateImpl(
      fakeCtx(),
      { text: "t", model: "anthropic/claude-opus-4-8" },
      { chat: replyWithUsage('{"categories":[]}') },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await moderateImpl(
      fakeCtx(),
      { text: "t", model: "anthropic/claude-opus-4-8", ledger: "L1" },
      { chat: replyWithUsage('{"categories":[]}'), costLedger: port },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.moderate");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });
});
