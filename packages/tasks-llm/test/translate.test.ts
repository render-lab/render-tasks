import { describe, expect, it } from "vitest";
import { translateImpl } from "../src/translate.js";
import type { ChatRequest, ChatResult } from "../src/chat.js";

describe("translateImpl", () => {
  it("trims and returns the translation with the target language", async () => {
    const res = await translateImpl(
      { text: "hello", targetLang: "French" },
      {
        chat: async (): Promise<ChatResult> => ({
          text: "  bonjour  ",
          model: "test/model",
          provider: "anthropic",
        }),
      },
    );
    expect(res.text).toBe("bonjour");
    expect(res.targetLang).toBe("French");
    expect(res.model).toBe("test/model");
  });

  it("includes the target and source languages and text in the prompt", async () => {
    let seen = "";
    await translateImpl(
      { text: "good morning", targetLang: "Spanish", sourceLang: "English" },
      {
        chat: async (req: ChatRequest): Promise<ChatResult> => {
          seen = req.messages[0]?.content ?? "";
          return { text: "buenos días", model: "m", provider: "anthropic" };
        },
      },
    );
    expect(seen).toContain("Spanish");
    expect(seen).toContain("English");
    expect(seen).toContain("good morning");
  });
});
