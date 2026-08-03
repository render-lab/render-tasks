import { describe, expect, it, vi } from "vitest";
import {
  defaultCostLedgerPort,
  finishUsage,
  ledgerKey,
  ledgerTtlSeconds,
  resetSharedLedgerPort,
  resolveLedgerPort,
  validateCostConfig,
  type CostLedgerPort,
} from "../src/costLedger.js";

function memPort(): CostLedgerPort & { pushed: Array<[string, string[], number | undefined]> } {
  const pushed: Array<[string, string[], number | undefined]> = [];
  return {
    pushed,
    async listPush(key, values, ttlSeconds) {
      pushed.push([key, values, ttlSeconds]);
      return pushed.length;
    },
    async listRange() {
      return [];
    },
    async del() {
      return 0;
    },
  };
}

describe("ledgerTtlSeconds", () => {
  it("defaults to 48h", () => {
    expect(ledgerTtlSeconds({})).toBe(172_800);
  });
  it("honors the env override", () => {
    expect(ledgerTtlSeconds({ LLM_COST_LEDGER_TTL_SECONDS: "60" })).toBe(60);
  });
  it("throws on a non-positive or non-numeric override", () => {
    expect(() => ledgerTtlSeconds({ LLM_COST_LEDGER_TTL_SECONDS: "0" })).toThrow();
    expect(() => ledgerTtlSeconds({ LLM_COST_LEDGER_TTL_SECONDS: "soon" })).toThrow();
  });
});

describe("validateCostConfig", () => {
  it("passes silently on valid (empty) config", () => {
    expect(() => validateCostConfig({})).not.toThrow();
  });
  it("throws on malformed LLM_PRICING", () => {
    expect(() => validateCostConfig({ LLM_PRICING: "{nope" })).toThrow(/LLM_PRICING/);
  });
  it("throws on a bad LLM_COST_LEDGER_TTL_SECONDS", () => {
    expect(() =>
      validateCostConfig({ LLM_COST_LEDGER_TTL_SECONDS: "soon" }),
    ).toThrow();
  });
});

describe("resolveLedgerPort", () => {
  it("returns undefined when no ledger is requested — no config needed", () => {
    expect(resolveLedgerPort(undefined, undefined, {})).toBeUndefined();
  });
  it("prefers an injected port", () => {
    const port = memPort();
    expect(resolveLedgerPort("L1", port, {})).toBe(port);
  });
  it("fails loudly when a ledger is requested but REDIS_URL is unset", () => {
    resetSharedLedgerPort();
    expect(() => resolveLedgerPort("L1", undefined, {})).toThrow(/REDIS_URL/);
  });
  it("fails loudly PRE-SPEND when a ledger is requested and LLM_PRICING is malformed", () => {
    const port = memPort();
    expect(() =>
      resolveLedgerPort("L1", port, { LLM_PRICING: "{nope" }),
    ).toThrow(/LLM_PRICING/);
  });
  it("fails loudly PRE-SPEND when a ledger is requested and the TTL override is bad", () => {
    const port = memPort();
    expect(() =>
      resolveLedgerPort("L1", port, { LLM_COST_LEDGER_TTL_SECONDS: "soon" }),
    ).toThrow();
  });
});

describe("defaultCostLedgerPort", () => {
  it("does not connect at construction (lazy client)", () => {
    resetSharedLedgerPort();
    // Construction with a URL present must not throw or connect.
    const port = defaultCostLedgerPort({ REDIS_URL: "redis://localhost:1" });
    expect(typeof port.listPush).toBe("function");
    resetSharedLedgerPort();
  });
});

describe("finishUsage", () => {
  it("prices usage and appends a record with the TTL", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 1000, outputTokens: 200 },
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage).toEqual({
      inputTokens: 1000,
      outputTokens: 200,
      estimatedCostUsd: (1000 * 5 + 200 * 25) / 1_000_000,
    });
    expect(port.pushed).toHaveLength(1);
    const [key, values, ttl] = port.pushed[0]!;
    expect(key).toBe(ledgerKey("L1"));
    expect(ttl).toBe(172_800);
    const rec = JSON.parse(values[0]!);
    expect(rec).toMatchObject({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      inputTokens: 1000,
      outputTokens: 200,
    });
    expect(typeof rec.at).toBe("string");
  });

  it("returns usage without appending when no ledger is set", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 10 },
      port,
      env: {},
    });
    expect(usage?.inputTokens).toBe(10);
    expect(port.pushed).toHaveLength(0);
  });

  it("appends a token-less record when the provider returned no usage", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.complete",
      model: "my/gateway-model",
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage).toBeUndefined();
    expect(port.pushed).toHaveLength(1);
    const rec = JSON.parse(port.pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.complete");
    expect(rec.inputTokens).toBeUndefined();
  });

  it("is best-effort: a failing port warns but does not throw", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const port: CostLedgerPort = {
      listPush: async () => {
        throw new Error("kv down");
      },
      listRange: async () => [],
      del: async () => 0,
    };
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 5 },
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage?.inputTokens).toBe(5);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("degrades (warns, does not throw) when LLM_PRICING is malformed and NO ledger is set", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 5, outputTokens: 1 },
      env: { LLM_PRICING: "{nope" },
    });
    expect(usage).toEqual({
      inputTokens: 5,
      outputTokens: 1,
      estimatedCostUsd: undefined,
    });
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("degrades (warns, does not throw) when LLM_PRICING is malformed even WITH a ledger present", async () => {
    // Regression guard: pricing evaluation in finishUsage must never throw
    // post-spend, regardless of whether a ledger append also happens.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.classify",
      model: "anthropic/claude-opus-4-8",
      usage: { inputTokens: 5 },
      ledger: "L1",
      port,
      env: { LLM_PRICING: "{nope" },
    });
    expect(usage?.estimatedCostUsd).toBeUndefined();
    expect(port.pushed).toHaveLength(1);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("leaves estimatedCostUsd undefined for unknown models", async () => {
    const port = memPort();
    const usage = await finishUsage({
      task: "llm.classify",
      model: "someprovider/mystery",
      usage: { inputTokens: 5 },
      ledger: "L1",
      port,
      env: {},
    });
    expect(usage).toEqual({ inputTokens: 5, outputTokens: undefined, estimatedCostUsd: undefined });
    const rec = JSON.parse(port.pushed[0]![1][0]!);
    expect(rec.estimatedCostUsd).toBeUndefined();
  });
});
