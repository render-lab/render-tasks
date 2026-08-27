import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { chatTurnImpl } from "../src/chatTurn.js";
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

describe("chatTurnImpl", () => {
  it("passes the conversation, system, and maxTokens through and returns the reply", async () => {
    let captured: ChatRequest | undefined;
    const res = await chatTurnImpl(
      fakeCtx(),
      {
        messages: [
          { role: "user", content: "hi" },
          { role: "assistant", content: "hello" },
          { role: "user", content: "how are you?" },
        ],
        system: "be terse",
        maxTokens: 42,
      },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          captured = req;
          return { text: "fine", model: "test/model", provider: "anthropic" };
        },
      },
    );
    expect(res.text).toBe("fine");
    expect(res.model).toBe("test/model");
    expect(captured?.system).toBe("be terse");
    expect(captured?.maxTokens).toBe(42);
    expect(captured?.messages).toHaveLength(3);
    expect(captured?.messages[2]?.content).toBe("how are you?");
  });

  it("returns usage from the provider", async () => {
    const res = await chatTurnImpl(
      fakeCtx(),
      {
        messages: [{ role: "user", content: "hi" }],
        model: "anthropic/claude-opus-4-8",
      },
      { chat: replyWithUsage("fine") },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await chatTurnImpl(
      fakeCtx(),
      {
        messages: [{ role: "user", content: "hi" }],
        model: "anthropic/claude-opus-4-8",
        ledger: "L1",
      },
      { chat: replyWithUsage("fine"), costLedger: port },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.chat");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });

  it("injects skills before the caller system prompt", async () => {
    let captured: ChatRequest | undefined;
    await chatTurnImpl(
      fakeCtx(),
      {
        messages: [{ role: "user", content: "hi" }],
        system: "caller rules",
        skills: ["file:skills/demo/SKILL.md"],
      },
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
    expect(captured?.system?.endsWith("caller rules")).toBe(true);
  });
});
