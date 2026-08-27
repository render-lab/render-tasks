import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { completeImpl } from "../src/complete.js";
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

describe("completeImpl", () => {
  it("passes prompt, system, and maxTokens through and returns the text", async () => {
    let captured: ChatRequest | undefined;
    const res = await completeImpl(
      fakeCtx(),
      { prompt: "hi", system: "be terse", maxTokens: 42 },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          captured = req;
          return { text: "hello", model: "test/model", provider: "anthropic" };
        },
      },
    );
    expect(res.text).toBe("hello");
    expect(captured?.system).toBe("be terse");
    expect(captured?.maxTokens).toBe(42);
    expect(captured?.messages[0]?.content).toBe("hi");
  });

  it("returns usage from the provider", async () => {
    const res = await completeImpl(
      fakeCtx(),
      { prompt: "hi", model: "anthropic/claude-opus-4-8" },
      { chat: replyWithUsage("hello") },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await completeImpl(
      fakeCtx(),
      { prompt: "hi", model: "anthropic/claude-opus-4-8", ledger: "L1" },
      { chat: replyWithUsage("hello"), costLedger: port },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.complete");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });
});

describe("stopReason passthrough", () => {
  it("surfaces a length stop so callers can detect truncated rewrites", async () => {
    const res = await completeImpl(
      fakeCtx(),
      { prompt: "rewrite the whole article" },
      {
        chat: async (): Promise<ChatResult> => ({
          text: "cut off mid-sen",
          model: "test/model",
          provider: "anthropic",
          stopReason: "length",
        }),
      },
    );
    expect(res.stopReason).toBe("length");
  });

  it("is undefined when the adapter does not report one", async () => {
    const res = await completeImpl(
      fakeCtx(),
      { prompt: "hi" },
      {
        chat: async (): Promise<ChatResult> => ({
          text: "hello",
          model: "test/model",
          provider: "openai",
        }),
      },
    );
    expect(res.stopReason).toBeUndefined();
  });
});

describe("skills option", () => {
  it("injects loaded skill text before the caller system prompt", async () => {
    let captured: ChatRequest | undefined;
    await completeImpl(
      fakeCtx(),
      { prompt: "edit this", system: "caller rules", skills: ["file:skills/no-ai-slop/SKILL.md"] },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          captured = req;
          return { text: "ok", model: "test/model", provider: "anthropic" };
        },
        skills: {
          fetchText: async () => "unused",
          readTextFile: async () => "---\nname: demo\n---\nskill body",
        },
      },
    );
    expect(captured?.system).toContain("# Skill: demo");
    expect(captured?.system?.indexOf("skill body")).toBeLessThan(captured!.system!.indexOf("caller rules"));
    expect(captured?.system?.endsWith("caller rules")).toBe(true);
  });

  it("leaves the system prompt untouched when skills is absent", async () => {
    let captured: ChatRequest | undefined;
    await completeImpl(
      fakeCtx(),
      { prompt: "hi", system: "just me" },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          captured = req;
          return { text: "ok", model: "test/model", provider: "anthropic" };
        },
      },
    );
    expect(captured?.system).toBe("just me");
  });
});
