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
