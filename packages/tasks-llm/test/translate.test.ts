import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { translateImpl } from "../src/translate.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";
import type { CostLedgerPort } from "../src/costLedger.js";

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

describe("translateImpl", () => {
  it("trims and returns the translation with the target language", async () => {
    const res = await translateImpl(
      fakeCtx(),
      { text: "hello", targetLang: "French" },
      {
        chat: async (): Promise<ChatResult> => ({
          text: "  bonjour  ",
          model: "test/model",
          provider: "anthropic",
        }),
      },
    );
    expect(res.text).toBe("bonjour");
    expect(res.targetLang).toBe("French");
    expect(res.model).toBe("test/model");
  });

  it("includes the target and source languages and text in the prompt", async () => {
    let seen = "";
    await translateImpl(
      fakeCtx(),
      { text: "good morning", targetLang: "Spanish", sourceLang: "English" },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          seen = req.messages[0]?.content ?? "";
          return { text: "buenos días", model: "m", provider: "anthropic" };
        },
      },
    );
    expect(seen).toContain("Spanish");
    expect(seen).toContain("English");
    expect(seen).toContain("good morning");
  });

  it("returns usage from the provider", async () => {
    const res = await translateImpl(
      fakeCtx(),
      { text: "hello", targetLang: "French", model: "anthropic/claude-opus-4-8" },
      { chat: replyWithUsage("bonjour") },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await translateImpl(
      fakeCtx(),
      {
        text: "hello",
        targetLang: "French",
        model: "anthropic/claude-opus-4-8",
        ledger: "L1",
      },
      { chat: replyWithUsage("bonjour"), costLedger: port },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.translate");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });
});
