import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { buildStepPrompt } from "../src/prompts.js";
import { planImpl } from "../src/plan.js";
import { reflectImpl } from "../src/reflect.js";

const tools = [
  {
    name: "search",
    description: "search the web",
    parameters: { type: "object", properties: { q: { type: "string" } } },
  },
  {
    name: "fetchUrl",
    description: "GET a URL",
    parameters: { type: "object", properties: { url: { type: "string" } } },
  },
];

describe("buildStepPrompt", () => {
  it("includes each tool name and the JSON-only instruction", () => {
    const { system, prompt } = buildStepPrompt({
      goal: "do the thing",
      history: [],
      tools,
    });
    for (const t of tools) expect(system).toContain(t.name);
    expect(system).toContain("ONLY a single JSON object");
    expect(system).toContain('"type":"tool"');
    expect(system).toContain('"type":"final"');
    expect(prompt).toContain("do the thing");
    expect(prompt).toContain("(none yet)");
  });

  it("renders prior history into the prompt", () => {
    const { prompt } = buildStepPrompt({
      goal: "g",
      history: [{ tool: "search", args: { q: "cats" }, observation: "found cats" }],
      tools,
    });
    expect(prompt).toContain("search");
    expect(prompt).toContain("found cats");
  });
});

describe("planImpl", () => {
  it("parses a steps array from model JSON", async () => {
    const complete = vi.fn(async () => ({
      text: '{"steps":["look it up","summarize"]}',
      model: "m",
    }));
    const res = await planImpl(fakeCtx(), { goal: "g" }, { complete } as any);
    expect(res.steps).toEqual(["look it up", "summarize"]);
    expect(res.model).toBe("m");
  });

  it("returns an empty plan when the model output is unparseable", async () => {
    const complete = vi.fn(async () => ({ text: "not json", model: "m" }));
    const res = await planImpl(fakeCtx(), { goal: "g" }, { complete } as any);
    expect(res.steps).toEqual([]);
  });
});

describe("reflectImpl", () => {
  it("parses done + critique from model JSON", async () => {
    const complete = vi.fn(async () => ({
      text: '{"done":true,"critique":"looks complete"}',
      model: "m",
    }));
    const res = await reflectImpl(fakeCtx(), { goal: "g", history: [] }, { complete } as any);
    expect(res).toEqual({ done: true, critique: "looks complete", model: "m" });
  });

  it("defaults to not-done on a garbled response", async () => {
    const complete = vi.fn(async () => ({ text: "???", model: "m" }));
    const res = await reflectImpl(fakeCtx(), { goal: "g", history: [] }, { complete } as any);
    expect(res.done).toBe(false);
    expect(res.critique).toBe("");
  });
});
