import { describe, expect, it } from "vitest";
import { DEFAULT_PRICING, estimateCostUsd, getPricing } from "../src/pricing.js";

describe("estimateCostUsd", () => {
  it("prices a known model from tokens", () => {
    // anthropic/claude-opus-4-8: $5/MTok in, $25/MTok out
    const cost = estimateCostUsd(
      "anthropic/claude-opus-4-8",
      { inputTokens: 1_000_000, outputTokens: 1_000_000 },
      {},
    );
    expect(cost).toBeCloseTo(30, 10);
  });
  it("returns undefined for an unknown model — never guesses", () => {
    expect(
      estimateCostUsd("someprovider/mystery", { inputTokens: 10 }, {}),
    ).toBeUndefined();
  });
  it("returns undefined when no token counts are present", () => {
    expect(estimateCostUsd("anthropic/claude-opus-4-8", {}, {})).toBeUndefined();
  });
  it("prices input-only usage (embeddings)", () => {
    const cost = estimateCostUsd(
      "openai/text-embedding-3-small",
      { inputTokens: 1_000_000 },
      {},
    );
    expect(cost).toBeCloseTo(DEFAULT_PRICING["openai/text-embedding-3-small"]!.inputUsdPerMTok, 10);
  });
});

describe("getPricing / LLM_PRICING override", () => {
  it("merges the env override over the defaults", () => {
    const env = {
      LLM_PRICING: JSON.stringify({
        "anthropic/claude-opus-4-8": { inputUsdPerMTok: 1, outputUsdPerMTok: 2 },
        "my/gateway-model": { inputUsdPerMTok: 7 },
      }),
    };
    const pricing = getPricing(env);
    expect(pricing["anthropic/claude-opus-4-8"]).toEqual({ inputUsdPerMTok: 1, outputUsdPerMTok: 2 });
    expect(pricing["my/gateway-model"]).toEqual({ inputUsdPerMTok: 7 });
    expect(pricing["anthropic/claude-haiku-4-5"]).toEqual(DEFAULT_PRICING["anthropic/claude-haiku-4-5"]);
  });
  it("throws on malformed LLM_PRICING JSON", () => {
    expect(() => getPricing({ LLM_PRICING: "{nope" })).toThrow(/LLM_PRICING/);
  });
  it("throws when LLM_PRICING is not an object", () => {
    expect(() => getPricing({ LLM_PRICING: "[1,2]" })).toThrow(/LLM_PRICING/);
  });
  it("throws naming the offending key when an entry is missing inputUsdPerMTok", () => {
    expect(() =>
      getPricing({ LLM_PRICING: JSON.stringify({ "my/model": {} }) }),
    ).toThrow(/my\/model/);
  });
  it("throws naming the offending key when inputUsdPerMTok is non-numeric", () => {
    expect(() =>
      getPricing({
        LLM_PRICING: JSON.stringify({ "my/model": { inputUsdPerMTok: "nope" } }),
      }),
    ).toThrow(/my\/model/);
  });
  it("throws naming the offending key when outputUsdPerMTok is non-numeric", () => {
    expect(() =>
      getPricing({
        LLM_PRICING: JSON.stringify({
          "my/model": { inputUsdPerMTok: 1, outputUsdPerMTok: "nope" },
        }),
      }),
    ).toThrow(/my\/model/);
  });
  it("never yields a NaN estimatedCostUsd (would serialize to null, violating the DTO contract)", () => {
    expect(() =>
      getPricing({ LLM_PRICING: JSON.stringify({ "my/model": {} }) }),
    ).toThrow();
  });
});
