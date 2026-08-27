import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { extractImpl } from "../src/extract.js";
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

describe("extractImpl", () => {
  it("parses the JSON object the model returns", async () => {
    const res = await extractImpl(
      fakeCtx(),
      { text: "Jane Doe, age 34", schema: { name: "string", age: "number" } },
      { chat: reply('{"name":"Jane Doe","age":34}') },
    );
    expect(res.data).toEqual({ name: "Jane Doe", age: 34 });
    expect(res.model).toBe("test/model");
  });

  it("parses JSON wrapped in code fences", async () => {
    const res = await extractImpl(
      fakeCtx(),
      { text: "x", schema: { ok: "boolean" } },
      { chat: reply('```json\n{"ok":true}\n```') },
    );
    expect(res.data).toEqual({ ok: true });
  });

  it("carries the schema shape and text into the prompt", async () => {
    let seen = "";
    await extractImpl(
      fakeCtx(),
      { text: "invoice body", schema: { total: "number" }, instructions: "amounts only" },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          seen = req.messages[0]?.content ?? "";
          return { text: "{}", model: "m", provider: "anthropic" };
        },
      },
    );
    expect(seen).toContain("invoice body");
    expect(seen).toContain("total");
    expect(seen).toContain("amounts only");
  });

  it("throws a clear error when nothing parses", async () => {
    await expect(
      extractImpl(
        fakeCtx(),
        { text: "x", schema: { a: "string" } },
        { chat: reply("I could not extract anything.") },
      ),
    ).rejects.toThrow(/did not return parseable JSON/);
  });

  it("passes maxTokens through to chat (default 1024)", async () => {
    let seen: number | undefined;
    const capture = async (req: ChatRequest): Promise<ChatResult> => {
      seen = req.maxTokens;
      return { text: "{}", model: "m", provider: "anthropic" };
    };
    await extractImpl(fakeCtx(), { text: "x", schema: { a: "string" } }, { chat: capture });
    expect(seen).toBe(1024);
    await extractImpl(
      fakeCtx(),
      { text: "x", schema: { a: "string" }, maxTokens: 8000 },
      { chat: capture },
    );
    expect(seen).toBe(8000);
  });

  it("passes the model override through to chat", async () => {
    const spy = vi.fn(
      async (_req: ChatRequest): Promise<ChatResult> => ({
        text: "{}",
        model: "openai/gpt-4o",
        provider: "openai",
      }),
    );
    await extractImpl(
      fakeCtx(),
      { text: "x", schema: { a: "string" }, model: "openai/gpt-4o" },
      { chat: spy },
    );
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ model: "openai/gpt-4o" }),
    );
  });

  it("returns usage from the provider", async () => {
    const res = await extractImpl(
      fakeCtx(),
      { text: "t", schema: { a: "string" }, model: "anthropic/claude-opus-4-8" },
      { chat: replyWithUsage('{"a":"x"}') },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends the ledger record BEFORE throwing on a parse failure", async () => {
    const { port, pushed } = memLedger();
    await expect(
      extractImpl(
        fakeCtx(),
        {
          text: "x",
          schema: { a: "string" },
          model: "anthropic/claude-opus-4-8",
          ledger: "L1",
        },
        { chat: reply("I could not extract anything."), costLedger: port },
      ),
    ).rejects.toThrow(/did not return parseable JSON/);
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.extract");
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await extractImpl(
      fakeCtx(),
      {
        text: "t",
        schema: { a: "string" },
        model: "anthropic/claude-opus-4-8",
        ledger: "L1",
      },
      { chat: replyWithUsage('{"a":"x"}'), costLedger: port },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.extract");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });
});
