import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { stepImpl } from "../src/step.js";

const tools = [
  {
    name: "search",
    description: "search the web",
    parameters: { type: "object", properties: { q: { type: "string" } } },
  },
];

describe("stepImpl", () => {
  it("parses a tool action from the model", async () => {
    const complete = vi.fn(async () => ({
      text: '{"type":"tool","tool":"search","args":{"q":"cats"},"thought":"look it up"}',
      model: "anthropic/x",
    }));
    const res = await stepImpl(
      fakeCtx(),
      { goal: "find cats", history: [], tools },
      { complete } as any,
    );
    expect(res.type).toBe("tool");
    expect(res.tool).toBe("search");
    expect(res.args).toEqual({ q: "cats" });
    expect(res.model).toBe("anthropic/x");
  });

  it("parses a final action", async () => {
    const complete = vi.fn(async () => ({
      text: '{"type":"final","answer":"done"}',
      model: "anthropic/x",
    }));
    const res = await stepImpl(
      fakeCtx(),
      { goal: "x", history: [], tools },
      { complete } as any,
    );
    expect(res).toMatchObject({ type: "final", answer: "done" });
  });

  it("tolerates fenced JSON around the action", async () => {
    const complete = vi.fn(async () => ({
      text: '```json\n{"type":"final","answer":"ok"}\n```',
      model: "m",
    }));
    const res = await stepImpl(
      fakeCtx(),
      { goal: "x", history: [], tools },
      { complete } as any,
    );
    expect(res).toMatchObject({ type: "final", answer: "ok" });
  });

  it("throws when the model output is not a valid action so the retry fires", async () => {
    const complete = vi.fn(async () => ({ text: "no json here", model: "m" }));
    await expect(
      stepImpl(fakeCtx(), { goal: "x", history: [], tools }, { complete } as any),
    ).rejects.toThrow(/could not parse/);
  });

  it("forwards the ledger id into the llm call", async () => {
    const complete = vi.fn(async () => ({
      text: '{"type":"final","answer":"ok"}',
      model: "m",
    }));
    await stepImpl(
      fakeCtx(),
      { goal: "g", history: [], tools: [], ledger: "L1" },
      { complete } as any,
    );
    expect(complete.mock.calls[0]![0].ledger).toBe("L1");
  });
});
