import { task, type TaskContext } from "@renderinc/sdk/workflows";
import {
  defaultCostLedgerPort,
  ledgerKey,
  type CostLedgerPort,
  type CostRecord,
} from "./costLedger.js";
import { LLM_RETRY } from "./retry.js";
import type { CostReportInput, CostReportLine, CostReportResult } from "./types.js";

export interface CostReportDeps {
  costLedger?: CostLedgerPort;
}

/**
 * Raw implementation of llm.costReport — read a run's cost ledger and aggregate
 * per (task, model). Estimates, not invoices: records are appended best-effort
 * and only priced for models known to the pricing table.
 */
export async function costReportImpl(
  ctx: TaskContext,
  input: CostReportInput,
  deps: CostReportDeps = {},
): Promise<CostReportResult> {
  const port = deps.costLedger ?? defaultCostLedgerPort();
  const key = ledgerKey(input.ledger);
  const raw = await port.listRange(key);

  const byLine = new Map<string, CostReportLine>();
  let skipped = 0;
  for (const item of raw) {
    let rec: CostRecord;
    try {
      rec = JSON.parse(item) as CostRecord;
    } catch {
      skipped++;
      continue;
    }
    if (typeof rec?.task !== "string" || typeof rec?.model !== "string") {
      skipped++;
      continue;
    }
    const k = `${rec.task}:${rec.model}`;
    const line =
      byLine.get(k) ??
      ({ task: rec.task, model: rec.model, calls: 0, inputTokens: 0, outputTokens: 0 } as CostReportLine);
    line.calls += 1;
    line.inputTokens += rec.inputTokens ?? 0;
    line.outputTokens += rec.outputTokens ?? 0;
    if (rec.estimatedCostUsd !== undefined) {
      line.estimatedCostUsd = (line.estimatedCostUsd ?? 0) + rec.estimatedCostUsd;
    }
    byLine.set(k, line);
  }
  if (skipped > 0) {
    console.warn(`llm.costReport: skipped ${skipped} malformed ledger record(s)`);
  }

  const lines = [...byLine.values()];
  const totals = lines.reduce<CostReportResult["totals"]>(
    (t, l) => ({
      calls: t.calls + l.calls,
      inputTokens: t.inputTokens + l.inputTokens,
      outputTokens: t.outputTokens + l.outputTokens,
      estimatedCostUsd:
        l.estimatedCostUsd === undefined
          ? t.estimatedCostUsd
          : (t.estimatedCostUsd ?? 0) + l.estimatedCostUsd,
    }),
    { calls: 0, inputTokens: 0, outputTokens: 0, estimatedCostUsd: undefined },
  );

  if (input.close) await port.del([key]);
  return { lines, totals };
}

/** Read (and optionally close) a run's cost ledger: per-(task, model) lines + totals. */
export const costReport = task({ name: "llm.costReport", retry: LLM_RETRY }, costReportImpl);
