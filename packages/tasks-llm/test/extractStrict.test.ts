import { describe, expect, it, vi } from "vitest";
import { fakeCtx } from "@render-lab/test-utils";

import { extractStrictImpl } from "../src/extractStrict.js";
import type { LlmDeps, StructuredRequest } from "../src/chat.js";

const SCHEMA = {
  type: "object",
  properties: {
    company: { type: "string" },
    amountUsd: { type: ["number", "null"] },
  },
  required: ["company"],
} as const;

/** Deps with only `structured` stubbed: `chat` throws if anything reaches it. */
function deps(
  structured: (req: StructuredRequest) => Promise<{
    data: Record<string, unknown>;
    model: string;
    provider: "anthropic" | "openai";
    usage?: { inputTokens?: number; outputTokens?: number };
  }>,
): LlmDeps {
  return {
    chat: (async () => {
      throw new Error("unexpected call to chat: extractStrict must use tool use");
    }) as LlmDeps["chat"],
    structured: structured as LlmDeps["structured"],
  };
}

describe("extractStrictImpl", () => {
  it.each([{}, { n: "7" }, { n: 7, extra: true }, [1]])(
    "rejects tool arguments outside the schema (%j)",
    async (data) => {
      const schema = {
        type: "object", properties: { n: { type: "integer" } }, required: ["n"], additionalProperties: false,
      };
      const port = deps(async () => ({
        data: data as Record<string, unknown>, model: "test", provider: "openai",
      }));
      await expect(extractStrictImpl(fakeCtx(), { text: "t", schema }, port))
        .rejects.toThrow(/object schema/);
    },
  );

  it.each(['{"n":1e999}', '{"extra":[{"n":-1e999}]}'])(
    "rejects numeric overflow even in untyped fields (%s)",
    async (raw) => {
      const port = deps(async () => ({
        data: JSON.parse(raw), model: "test", provider: "openai",
      }));
      await expect(extractStrictImpl(fakeCtx(), {
        text: "t", schema: { type: "object", properties: { n: { type: "number" } } },
      }, port)).rejects.toThrow(/object schema/);
    },
  );

  it("rejects invalid schemas before calling the provider", async () => {
    const structured = vi.fn();
    await expect(extractStrictImpl(
      fakeCtx(), { text: "t", schema: { type: "invalid" } }, deps(structured),
    )).rejects.toThrow(/schema/);
    expect(structured).not.toHaveBeenCalled();
  });

  it("sends the schema to the provider rather than the prompt", async () => {
    const structured = vi.fn(async () => ({
      data: { company: "Acme" },
      model: "claude",
      provider: "anthropic" as const,
    }));

    await extractStrictImpl(
      fakeCtx(),
      { text: "Acme wants to sponsor", schema: SCHEMA as never },
      deps(structured),
    );

    const req = structured.mock.calls[0]![0] as StructuredRequest;
    expect(req.schema).toBe(SCHEMA);
    // The prompt carries the text, not a serialized shape - that is the whole
    // difference from llm.extract.
    expect(req.messages[0]!.content).toBe("Acme wants to sponsor");
    expect(JSON.stringify(req.messages)).not.toContain("properties");
  });

  it("returns the tool input as data", async () => {
    const structured = vi.fn(async () => ({
      data: { company: "Acme", amountUsd: 5000 },
      model: "claude-x",
      provider: "anthropic" as const,
    }));

    const res = await extractStrictImpl(
      fakeCtx(),
      { text: "t", schema: SCHEMA as never },
      deps(structured),
    );

    expect(res.data).toEqual({ company: "Acme", amountUsd: 5000 });
    expect(res.model).toBe("claude-x");
  });

  it("instructs the model not to invent values, and appends caller instructions", async () => {
    const structured = vi.fn(async () => ({
      data: { company: "Acme" },
      model: "m",
      provider: "anthropic" as const,
    }));

    await extractStrictImpl(
      fakeCtx(),
      { text: "t", schema: SCHEMA as never, instructions: "amountUsd is null when unstated." },
      deps(structured),
    );

    const req = structured.mock.calls[0]![0] as StructuredRequest;
    expect(req.system).toMatch(/never invent a value/i);
    expect(req.system).toContain("amountUsd is null when unstated.");
  });

  it("forces a single tool call, defaulting the tool name", async () => {
    const structured = vi.fn(async () => ({
      data: { company: "Acme" },
      model: "m",
      provider: "anthropic" as const,
    }));

    await extractStrictImpl(fakeCtx(), { text: "t", schema: SCHEMA as never }, deps(structured));

    const req = structured.mock.calls[0]![0] as StructuredRequest;
    expect(req.toolName).toBe("emit");
    expect(req.system).toMatch(/exactly once/i);
  });

  it("honours an explicit tool name and token budget", async () => {
    const structured = vi.fn(async () => ({
      data: { company: "Acme" },
      model: "m",
      provider: "anthropic" as const,
    }));

    await extractStrictImpl(
      fakeCtx(),
      { text: "t", schema: SCHEMA as never, toolName: "classify", maxTokens: 4096 },
      deps(structured),
    );

    const req = structured.mock.calls[0]![0] as StructuredRequest;
    expect(req.toolName).toBe("classify");
    expect(req.maxTokens).toBe(4096);
  });

  it("lets a provider error surface so the durable retry fires", async () => {
    const structured = vi.fn(async () => {
      throw new Error("model returned no tool_use block for \"emit\"");
    });

    await expect(
      extractStrictImpl(fakeCtx(), { text: "t", schema: SCHEMA as never }, deps(structured as never)),
    ).rejects.toThrow(/no tool_use block/);
  });
});
