import { describe, expect, it } from "vitest";
import { summarizeImpl } from "../src/summarize.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";

describe("summarizeImpl", () => {
  it("trims and returns the model summary", async () => {
    const res = await summarizeImpl(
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
});
