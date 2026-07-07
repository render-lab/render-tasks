import { describe, expect, it, vi } from "vitest";
import { classifyImpl } from "../src/classify.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";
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

describe("classifyImpl", () => {
  it("returns labels parsed from a clean JSON response", async () => {
    const res = await classifyImpl(
      { text: "app crashes on launch", labels },
      { chat: reply('{"labels":["bug"],"reasoning":"crash on startup"}') },
    );
    expect(res.labels).toEqual(["bug"]);
    expect(res.reasoning).toBe("crash on startup");
    expect(res.model).toBe("test/model");
  });

  it("parses JSON wrapped in code fences", async () => {
    const res = await classifyImpl(
      { text: "add dark mode", labels },
      { chat: reply('```json\n{"labels":["feature"]}\n```') },
    );
    expect(res.labels).toEqual(["feature"]);
  });

  it("drops labels that are not in the allowed set", async () => {
    const res = await classifyImpl(
      { text: "x", labels },
      { chat: reply('{"labels":["bug","totally-made-up"]}') },
    );
    expect(res.labels).toEqual(["bug"]);
  });

  it("caps the number of labels at maxLabels", async () => {
    const res = await classifyImpl(
      { text: "x", labels, maxLabels: 1 },
      { chat: reply('{"labels":["bug","feature","docs"]}') },
    );
    expect(res.labels).toEqual(["bug"]);
  });

  it("de-duplicates repeated labels before capping", async () => {
    const res = await classifyImpl(
      { text: "x", labels, maxLabels: 2 },
      { chat: reply('{"labels":["bug","bug","feature"]}') },
    );
    expect(res.labels).toEqual(["bug", "feature"]);
  });

  it("returns an empty array when the model returns non-JSON", async () => {
    const res = await classifyImpl(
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
    await classifyImpl({ text: "x", labels, model: "openai/gpt-4o" }, { chat: spy });
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ model: "openai/gpt-4o" }),
    );
  });
});
