import { describe, expect, it } from "vitest";
import { resolveProvider } from "../src/chat.js";

describe("resolveProvider", () => {
  it("routes an anthropic/ prefix to the Anthropic provider", () => {
    expect(resolveProvider("anthropic/claude-opus-4-8", {})).toEqual({
      provider: "anthropic",
      model: "claude-opus-4-8",
    });
  });

  it("routes an openai/ prefix to the OpenAI provider", () => {
    expect(resolveProvider("openai/gpt-4o", {})).toEqual({
      provider: "openai",
      model: "gpt-4o",
    });
  });

  it("routes everything through the gateway when LLM_BASE_URL is set, keeping the full model string", () => {
    expect(
      resolveProvider("anthropic/claude-opus-4-8", {
        LLM_BASE_URL: "https://gateway.example/v1",
      }),
    ).toEqual({
      provider: "openai",
      model: "anthropic/claude-opus-4-8",
      baseURL: "https://gateway.example/v1",
    });
  });

  it("throws on a missing provider prefix", () => {
    expect(() => resolveProvider("gpt-4o", {})).toThrow(/provider prefix/);
  });

  it("throws on an unknown provider prefix", () => {
    expect(() => resolveProvider("cohere/command", {})).toThrow(/Unknown model provider/);
  });
});
