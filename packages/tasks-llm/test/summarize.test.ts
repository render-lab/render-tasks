import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { summarizeImpl } from "../src/summarize.js";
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

describe("summarizeImpl", () => {
  it("trims and returns the model summary", async () => {
    const res = await summarizeImpl(
      fakeCtx(),
      { text: "a long body of text" },
      {
        chat: async (): Promise<ChatResult> => ({
          text: "  A concise summary.  ",
          model: "test/model",
          provider: "anthropic",
        }),
      },
    );
    expect(res.summary).toBe("A concise summary.");
    expect(res.model).toBe("test/model");
  });

  it("includes custom instructions and the word target in the prompt", async () => {
    let seen = "";
    await summarizeImpl(
      fakeCtx(),
      { text: "body", instructions: "focus on risks", maxWords: 30 },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          seen = req.messages[0]?.content ?? "";
          return { text: "s", model: "m", provider: "anthropic" };
        },
      },
    );
    expect(seen).toContain("focus on risks");
    expect(seen).toContain("30 words");
  });

  it("returns usage from the provider", async () => {
    const res = await summarizeImpl(
      fakeCtx(),
      { text: "t", model: "anthropic/claude-opus-4-8" },
      { chat: replyWithUsage("a summary") },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await summarizeImpl(
      fakeCtx(),
      { text: "t", model: "anthropic/claude-opus-4-8", ledger: "L1" },
      { chat: replyWithUsage("a summary"), costLedger: port },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.summarize");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });
});
