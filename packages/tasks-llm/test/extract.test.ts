import { describe, expect, it, vi } from "vitest";
import { extractImpl } from "../src/extract.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";

const reply =
  (text: string) =>
  async (_req: ChatRequest): Promise<ChatResult> => ({
    text,
    model: "test/model",
    provider: "anthropic",
  });

describe("extractImpl", () => {
  it("parses the JSON object the model returns", async () => {
    const res = await extractImpl(
      { text: "Jane Doe, age 34", schema: { name: "string", age: "number" } },
      { chat: reply('{"name":"Jane Doe","age":34}') },
    );
    expect(res.data).toEqual({ name: "Jane Doe", age: 34 });
    expect(res.model).toBe("test/model");
  });

  it("parses JSON wrapped in code fences", async () => {
    const res = await extractImpl(
      { text: "x", schema: { ok: "boolean" } },
      { chat: reply('```json\n{"ok":true}\n```') },
    );
    expect(res.data).toEqual({ ok: true });
  });

  it("carries the schema shape and text into the prompt", async () => {
    let seen = "";
    await extractImpl(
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
    await extractImpl({ text: "x", schema: { a: "string" } }, { chat: capture });
    expect(seen).toBe(1024);
    await extractImpl(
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
      { text: "x", schema: { a: "string" }, model: "openai/gpt-4o" },
      { chat: spy },
    );
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ model: "openai/gpt-4o" }),
    );
  });
});
