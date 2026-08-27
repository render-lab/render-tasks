import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { classifyImpl } from "../src/classify.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";
import type { CostLedgerPort } from "../src/costLedger.js";
import type { LabelOption } from "../src/types.js";

const labels: LabelOption[] = [
  { name: "bug", description: "a defect" },
  { name: "feature", description: "an enhancement" },
  { name: "docs" },
];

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

describe("classifyImpl", () => {
  it("returns labels parsed from a clean JSON response", async () => {
    const res = await classifyImpl(
      fakeCtx(),
      { text: "app crashes on launch", labels },
      { chat: reply('{"labels":["bug"],"reasoning":"crash on startup"}') },
    );
    expect(res.labels).toEqual(["bug"]);
    expect(res.reasoning).toBe("crash on startup");
    expect(res.model).toBe("test/model");
  });

  it("parses JSON wrapped in code fences", async () => {
    const res = await classifyImpl(
      fakeCtx(),
      { text: "add dark mode", labels },
      { chat: reply('```json\n{"labels":["feature"]}\n```') },
    );
    expect(res.labels).toEqual(["feature"]);
  });

  it("drops labels that are not in the allowed set", async () => {
    const res = await classifyImpl(
      fakeCtx(),
      { text: "x", labels },
      { chat: reply('{"labels":["bug","totally-made-up"]}') },
    );
    expect(res.labels).toEqual(["bug"]);
  });

  it("caps the number of labels at maxLabels", async () => {
    const res = await classifyImpl(
      fakeCtx(),
      { text: "x", labels, maxLabels: 1 },
      { chat: reply('{"labels":["bug","feature","docs"]}') },
    );
    expect(res.labels).toEqual(["bug"]);
  });

  it("de-duplicates repeated labels before capping", async () => {
    const res = await classifyImpl(
      fakeCtx(),
      { text: "x", labels, maxLabels: 2 },
      { chat: reply('{"labels":["bug","bug","feature"]}') },
    );
    expect(res.labels).toEqual(["bug", "feature"]);
  });

  it("returns an empty array when the model returns non-JSON", async () => {
    const res = await classifyImpl(
      fakeCtx(),
      { text: "x", labels },
      { chat: reply("I could not classify this.") },
    );
    expect(res.labels).toEqual([]);
  });

  it("passes the model override through to chat", async () => {
    const spy = vi.fn(
      async (_req: ChatRequest): Promise<ChatResult> => ({
        text: '{"labels":[]}',
        model: "openai/gpt-4o",
        provider: "openai",
      }),
    );
    await classifyImpl(fakeCtx(), { text: "x", labels, model: "openai/gpt-4o" }, { chat: spy });
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ model: "openai/gpt-4o" }),
    );
  });

  it("returns usage from the provider", async () => {
    const res = await classifyImpl(
      fakeCtx(),
      { text: "t", labels, model: "anthropic/claude-opus-4-8" },
      { chat: replyWithUsage('{"labels":["bug"]}') },
    );
    expect(res.usage).toEqual({
      inputTokens: 100,
      outputTokens: 20,
      estimatedCostUsd: (100 * 5 + 20 * 25) / 1_000_000,
    });
  });

  it("appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    await classifyImpl(
      fakeCtx(),
      { text: "t", labels, model: "anthropic/claude-opus-4-8", ledger: "L1" },
      { chat: replyWithUsage('{"labels":["bug"]}'), costLedger: port },
    );
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.classify");
    expect(rec.model).toBe("anthropic/claude-opus-4-8");
  });
});
