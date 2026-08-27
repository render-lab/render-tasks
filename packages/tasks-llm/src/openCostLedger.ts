import { randomUUID } from "node:crypto";
import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { LLM_RETRY } from "./retry.js";
import type { CostLedger } from "./types.js";

/**
 * Raw implementation of llm.openCostLedger — mint a run-scoped cost-ledger id.
 * It is a task (not a helper) so the id is memoized by the durable checkpoint
 * cache: a workflow replay reuses the same id instead of minting a new one.
 */
export async function openCostLedgerImpl(ctx: TaskContext): Promise<CostLedger> {
  return { ledgerId: randomUUID() };
}

/** Mint a replay-stable cost-ledger id for this run. */
export const openCostLedger = task(
  { name: "llm.openCostLedger", retry: LLM_RETRY },
  openCostLedgerImpl,
);
