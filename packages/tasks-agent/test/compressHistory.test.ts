import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { compressHistoryImpl } from "../src/compressHistory.js";
import type { AgentStepRecord } from "../src/types.js";

const history: AgentStepRecord[] = [
  { thought: "look it up", tool: "search", args: { q: "cats" }, observation: "found many cats" },
  { thought: "done", observation: "enough info" },
];

describe("compressHistoryImpl", () => {
  it("summarizes the trace via the injected complete seam", async () => {
    const complete = vi.fn(async () => ({
      text: "  Searched for cats and found plenty.  ",
      model: "m",
    }));
    const res = await compressHistoryImpl(fakeCtx(), { history }, { complete } as any);
    expect(res).toEqual({ summary: "Searched for cats and found plenty." });
    expect(complete).toHaveBeenCalledOnce();
    // The rendered history reaches the model.
    expect(complete.mock.calls[0]![0].prompt).toContain("found many cats");
  });

  it("passes the maxWords cap into the prompt", async () => {
    const complete = vi.fn(async () => ({ text: "short", model: "m" }));
    await compressHistoryImpl(fakeCtx(), { history, maxWords: 40 }, { complete } as any);
    expect(complete.mock.calls[0]![0].system).toContain("40 words");
  });

  it("returns an empty summary without calling the model on empty history", async () => {
    const complete = vi.fn(async () => ({ text: "x", model: "m" }));
    const res = await compressHistoryImpl(fakeCtx(), { history: [] }, { complete } as any);
    expect(res).toEqual({ summary: "" });
    expect(complete).not.toHaveBeenCalled();
  });

  it("forwards the ledger id into the llm call", async () => {
    const complete = vi.fn(async () => ({ text: "summary", model: "m" }));
    await compressHistoryImpl(fakeCtx(), { history, ledger: "L1" }, { complete } as any);
    expect(complete.mock.calls[0]![0].ledger).toBe("L1");
  });
});
