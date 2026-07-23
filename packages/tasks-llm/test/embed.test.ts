import { describe, expect, it } from "vitest";
import { embedImpl } from "../src/embed.js";
import { embedTexts, type EmbedRequest, type EmbedFnResult } from "../src/embedding.js";

describe("embedImpl", () => {
  it("passes texts and the default model through and returns the vectors", async () => {
    let captured: EmbedRequest | undefined;
    const res = await embedImpl(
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
});

describe("embedTexts", () => {
  it("rejects anthropic-prefixed models (no embeddings endpoint)", async () => {
    await expect(
      embedTexts({ model: "anthropic/claude-opus-4-8", texts: ["a"] }),
    ).rejects.toThrow(/cannot embed/i);
  });
});
