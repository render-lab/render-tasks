import { fakeCtx } from "@render-lab/test-utils";
import { describe, expect, it, vi } from "vitest";
import { costReportImpl } from "../src/costReport.js";
import type { CostLedgerPort } from "../src/costLedger.js";

const rec = (task: string, model: string, inTok?: number, outTok?: number, cost?: number) =>
  JSON.stringify({ task, model, inputTokens: inTok, outputTokens: outTok, estimatedCostUsd: cost, at: "2026-08-03T00:00:00Z" });

function portWith(items: string[]) {
  const deleted: string[][] = [];
  const port: CostLedgerPort = {
    listPush: async () => items.length,
    listRange: async () => items,
    del: async (keys) => {
      deleted.push(keys);
      return keys.length;
    },
  };
  return { port, deleted };
}

describe("costReportImpl", () => {
  it("aggregates per (task, model) and totals", async () => {
    const { port } = portWith([
      rec("llm.complete", "anthropic/claude-opus-4-8", 100, 10, 0.00075),
      rec("llm.complete", "anthropic/claude-opus-4-8", 200, 20, 0.0015),
      rec("llm.classify", "anthropic/claude-haiku-4-5", 50, 5, 0.000075),
    ]);
    const res = await costReportImpl(fakeCtx(), { ledger: "L1" }, { costLedger: port });
    expect(res.lines).toHaveLength(2);
    const complete = res.lines.find((l) => l.task === "llm.complete")!;
    expect(complete.task).toBe("llm.complete");
    expect(complete.model).toBe("anthropic/claude-opus-4-8");
    expect(complete.calls).toBe(2);
    expect(complete.inputTokens).toBe(300);
    expect(complete.outputTokens).toBe(30);
    expect(complete.estimatedCostUsd).toBeCloseTo(0.00225, 10);
    expect(res.totals.calls).toBe(3);
    expect(res.totals.inputTokens).toBe(350);
    expect(res.totals.estimatedCostUsd).toBeCloseTo(0.002325, 10);
  });

  it("keeps totals cost undefined only when no record priced", async () => {
    const { port } = portWith([rec("llm.complete", "my/gateway", 10, 1, undefined)]);
    const res = await costReportImpl(fakeCtx(), { ledger: "L1" }, { costLedger: port });
    expect(res.lines[0]!.estimatedCostUsd).toBeUndefined();
    expect(res.totals.estimatedCostUsd).toBeUndefined();
  });

  it("skips malformed records with a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { port } = portWith(["{broken", rec("llm.complete", "m", 1, 1, 0.1)]);
    const res = await costReportImpl(fakeCtx(), { ledger: "L1" }, { costLedger: port });
    expect(res.totals.calls).toBe(1);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("deletes the ledger key when close is set", async () => {
    const { port, deleted } = portWith([rec("llm.complete", "m", 1, 1, 0.1)]);
    await costReportImpl(fakeCtx(), { ledger: "L1", close: true }, { costLedger: port });
    expect(deleted).toEqual([["llm:cost:L1"]]);
  });

  it("returns an empty report for an unknown/expired ledger", async () => {
    const { port } = portWith([]);
    const res = await costReportImpl(fakeCtx(), { ledger: "nope" }, { costLedger: port });
    expect(res.lines).toEqual([]);
    expect(res.totals).toEqual({
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: undefined,
    });
  });
});
