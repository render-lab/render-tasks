import { describe, expect, it } from "vitest";
import { outputTokensFrom, resolveProvider } from "../src/chat.js";

describe("resolveProvider", () => {
  it("routes an anthropic/ prefix to the Anthropic provider", () => {
    expect(resolveProvider("anthropic/claude-opus-4-8", {})).toEqual({
      provider: "anthropic",
      transport: "anthropic",
      model: "claude-opus-4-8",
      apiKeyEnv: ["ANTHROPIC_API_KEY"],
    });
  });

  it("routes an openai/ prefix to the OpenAI provider", () => {
    expect(resolveProvider("openai/gpt-4o", {})).toEqual({
      provider: "openai",
      transport: "openai",
      model: "gpt-4o",
      apiKeyEnv: ["LLM_API_KEY", "OPENAI_API_KEY"],
    });
  });

  it("routes everything through the gateway when LLM_BASE_URL is set, keeping the full model string", () => {
    expect(
      resolveProvider("anthropic/claude-opus-4-8", {
        LLM_BASE_URL: "https://gateway.example/v1",
      }),
    ).toEqual({
      provider: "openai",
      transport: "openai",
      model: "anthropic/claude-opus-4-8",
      baseURL: "https://gateway.example/v1",
      apiKeyEnv: ["LLM_API_KEY", "OPENAI_API_KEY"],
    });
  });

  describe("google/", () => {
    it("travels over the OpenAI client but reports itself as google", () => {
      // The distinction matters for the cost ledger and for anything logging
      // which vendor served a call: the transport is an implementation detail.
      const r = resolveProvider("google/gemini-3.1-pro-preview", {});
      expect(r.provider).toBe("google");
      expect(r.transport).toBe("openai");
    });

    it("points at Gemini's OpenAI-compatible endpoint", () => {
      expect(resolveProvider("google/gemini-3.1-pro-preview", {}).baseURL).toBe(
        "https://generativelanguage.googleapis.com/v1beta/openai/",
      );
    });

    it("strips the prefix, since the endpoint wants the bare model id", () => {
      expect(resolveProvider("google/gemini-3.1-pro-preview", {}).model).toBe("gemini-3.1-pro-preview");
    });

    it("reads only Google keys", () => {
      // Never falls back to OPENAI_API_KEY: handing an OpenAI key to Google fails
      // confusingly, and silently using an unrelated key is worse than "not set".
      const env = resolveProvider("google/gemini-3.1-pro-preview", {}).apiKeyEnv;
      expect(env).toEqual(["GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY"]);
      expect(env).not.toContain("OPENAI_API_KEY");
      expect(env).not.toContain("LLM_API_KEY");
    });

    it("accepts gemini/ as an alias, since that is what people type", () => {
      expect(resolveProvider("gemini/gemini-3.7-flash", {}).provider).toBe("google");
    });

    it("still defers to an explicit gateway", () => {
      // LLM_BASE_URL is an operator saying "send everything here". It wins.
      const r = resolveProvider("google/gemini-3.1-pro-preview", {
        LLM_BASE_URL: "https://gateway.example/v1",
      });
      expect(r.baseURL).toBe("https://gateway.example/v1");
      expect(r.model).toBe("google/gemini-3.1-pro-preview");
    });
  });

  it("throws on a missing provider prefix", () => {
    expect(() => resolveProvider("gpt-4o", {})).toThrow(/provider prefix/);
  });

  it("names google in the missing-prefix message, so the fix is discoverable", () => {
    expect(() => resolveProvider("gemini-3.1-pro-preview", {})).toThrow(/google\//);
  });

  it("throws on an unknown provider prefix", () => {
    expect(() => resolveProvider("cohere/command", {})).toThrow(/Unknown model provider/);
  });
});

describe("outputTokensFrom", () => {
  it("counts reasoning the provider billed but did not itemize", () => {
    // Real numbers from a gemini-3.7-flash call: 308 tokens of thinking that
    // completion_tokens alone would have hidden from the ledger.
    expect(
      outputTokensFrom({ prompt_tokens: 15, completion_tokens: 54, total_tokens: 377 }),
    ).toBe(362);
  });

  it("leaves a non-thinking model's count alone", () => {
    expect(
      outputTokensFrom({ prompt_tokens: 10, completion_tokens: 40, total_tokens: 50 }),
    ).toBe(40);
  });

  it("never returns less than completion_tokens", () => {
    // A provider whose total is inconsistent must not shrink the output count.
    expect(
      outputTokensFrom({ prompt_tokens: 10, completion_tokens: 40, total_tokens: 20 }),
    ).toBe(40);
  });

  it("falls back to completion_tokens when total is missing", () => {
    expect(outputTokensFrom({ prompt_tokens: 10, completion_tokens: 40 })).toBe(40);
  });

  it("falls back when prompt_tokens is missing", () => {
    expect(outputTokensFrom({ completion_tokens: 40, total_tokens: 100 })).toBe(40);
  });

  it("is undefined when there is no usage at all", () => {
    expect(outputTokensFrom(undefined)).toBeUndefined();
  });
});
