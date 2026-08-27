import type { TaskContext } from "@renderinc/sdk/workflows";
import { chatTurn } from "./chatTurn.js";
import { classify } from "./classify.js";
import { complete } from "./complete.js";
import { costReport } from "./costReport.js";
import { embed } from "./embed.js";
import { extract } from "./extract.js";
import { moderate } from "./moderate.js";
import { rerank } from "./rerank.js";
import { summarize } from "./summarize.js";
import { translate } from "./translate.js";
import type {
  ChatTurnInput,
  ClassifyInput,
  CompleteInput,
  CostLedger,
  EmbedInput,
  ExtractInput,
  ModerateInput,
  RerankInput,
  SummarizeInput,
  TranslateInput,
} from "./types.js";

type NoLedger<T> = Omit<T, "ledger">;

/**
 * Ergonomic binding: the same registered llm.* tasks with `ledger` pre-filled
 * via input currying. Pure — no re-registration, no new task names, safe to
 * call from workflow orchestrator code (no clocks, no randomness).
 *
 * Takes the calling task's context because SDK 1.0 dispatches a chained run
 * through `ctx.run`: a wrapped task is a definition, not a callable. Each bound
 * method still runs as its own child run under the pack's retry policy.
 */
export function withLedger(ctx: TaskContext, ledgerOrId: string | CostLedger) {
  const ledger = typeof ledgerOrId === "string" ? ledgerOrId : ledgerOrId.ledgerId;
  return {
    /** The bound ledger id — forward this to composing tasks (e.g. agent.loop). */
    ledgerId: ledger,
    classify: (input: NoLedger<ClassifyInput>) => ctx.run(classify, { ...input, ledger }),
    summarize: (input: NoLedger<SummarizeInput>) => ctx.run(summarize, { ...input, ledger }),
    complete: (input: NoLedger<CompleteInput>) => ctx.run(complete, { ...input, ledger }),
    extract: (input: NoLedger<ExtractInput>) => ctx.run(extract, { ...input, ledger }),
    chatTurn: (input: NoLedger<ChatTurnInput>) => ctx.run(chatTurn, { ...input, ledger }),
    moderate: (input: NoLedger<ModerateInput>) => ctx.run(moderate, { ...input, ledger }),
    translate: (input: NoLedger<TranslateInput>) => ctx.run(translate, { ...input, ledger }),
    rerank: (input: NoLedger<RerankInput>) => ctx.run(rerank, { ...input, ledger }),
    embed: (input: NoLedger<EmbedInput>) => ctx.run(embed, { ...input, ledger }),
    costReport: (input?: { close?: boolean }) =>
      ctx.run(costReport, { ledger, close: input?.close }),
  };
}
