import { describe, expect, it } from "vitest";
import { completeImpl } from "../src/complete.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";

describe("completeImpl", () => {
  it("passes prompt, system, and maxTokens through and returns the text", async () => {
    let captured: ChatRequest | undefined;
    const res = await completeImpl(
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
});

describe("stopReason passthrough", () => {
  it("surfaces a length stop so callers can detect truncated rewrites", async () => {
    const res = await completeImpl(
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
