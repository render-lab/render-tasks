import { describe, expect, it } from "vitest";
import { normalizeAnthropicStop, normalizeOpenAiStop } from "../src/chat.js";

describe("stop reason normalization", () => {
  it("maps Anthropic stop_reason values", () => {
    expect(normalizeAnthropicStop("max_tokens")).toBe("length");
    expect(normalizeAnthropicStop("refusal")).toBe("refusal");
    expect(normalizeAnthropicStop("end_turn")).toBe("end");
    expect(normalizeAnthropicStop("stop_sequence")).toBe("end");
    expect(normalizeAnthropicStop(null)).toBe("end");
  });

  it("maps OpenAI finish_reason values", () => {
    expect(normalizeOpenAiStop("length")).toBe("length");
    expect(normalizeOpenAiStop("content_filter")).toBe("refusal");
    expect(normalizeOpenAiStop("stop")).toBe("end");
    expect(normalizeOpenAiStop(undefined)).toBe("end");
  });
});
