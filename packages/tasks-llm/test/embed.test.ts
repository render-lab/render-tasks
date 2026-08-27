import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it } from "vitest";
import { embedImpl } from "../src/embed.js";
import { embedTexts, type EmbedRequest, type EmbedFnResult } from "../src/embedding.js";
import type { CostLedgerPort } from "../src/costLedger.js";

const fakeEmbedWithUsage = async (_req: EmbedRequest): Promise<EmbedFnResult> => ({
  embeddings: [[0.1]],
  model: "text-embedding-3-small",
  usage: { inputTokens: 7 },
});

function memLedger() {
  const pushed: Array<[string, string[]]> = [];
  const port: CostLedgerPort = {
    listPush: async (key, values) => {
      pushed.push([key, values]);
      return pushed.length;
    },
    listRange: async () => [],
    del: async () => 0,
  };
  return { port, pushed };
}

describe("embedImpl", () => {
  it("passes texts and the default model through and returns the vectors", async () => {
    let captured: EmbedRequest | undefined;
    const res = await embedImpl(
      fakeCtx(),
      { texts: ["a", "b"] },
      {
        embed: async (req: EmbedRequest): Promise<EmbedFnResult> => {
          captured = req;
          return { embeddings: [[0.1], [0.2]], model: "text-embedding-3-small" };
        },
      },
    );
    expect(res.embeddings).toEqual([[0.1], [0.2]]);
    expect(res.model).toBe("text-embedding-3-small");
    expect(captured?.texts).toEqual(["a", "b"]);
    expect(captured?.model).toBe("openai/text-embedding-3-small");
  });

  it("honors an explicit model override", async () => {
    let captured: EmbedRequest | undefined;
    await embedImpl(
      fakeCtx(),
      { texts: ["a"], model: "openai/text-embedding-3-large" },
      {
        embed: async (req) => {
          captured = req;
          return { embeddings: [[0]], model: "text-embedding-3-large" };
        },
      },
    );
    expect(captured?.model).toBe("openai/text-embedding-3-large");
  });

  it("returns an empty batch without calling the provider", async () => {
    let called = false;
    const res = await embedImpl(
      fakeCtx(),
      { texts: [] },
      {
        embed: async () => {
          called = true;
          return { embeddings: [], model: "x" };
        },
      },
    );
    expect(res.embeddings).toEqual([]);
    expect(called).toBe(false);
  });

  it("returns usage and appends a ledger record when input.ledger is set", async () => {
    const { port, pushed } = memLedger();
    const res = await embedImpl(
      fakeCtx(),
      { texts: ["a"], model: "openai/text-embedding-3-small", ledger: "L1" },
      { embed: fakeEmbedWithUsage, costLedger: port },
    );
    expect(res.usage).toEqual({
      inputTokens: 7,
      outputTokens: undefined,
      estimatedCostUsd: (7 * 0.02) / 1_000_000,
    });
    expect(pushed).toHaveLength(1);
    expect(pushed[0]![0]).toBe("llm:cost:L1");
    const rec = JSON.parse(pushed[0]![1][0]!);
    expect(rec.task).toBe("llm.embed");
  });
});

describe("embedTexts", () => {
  it("rejects anthropic-prefixed models (no embeddings endpoint)", async () => {
    await expect(
      embedTexts({ model: "anthropic/claude-opus-4-8", texts: ["a"] }),
    ).rejects.toThrow(/cannot embed/i);
  });
});
