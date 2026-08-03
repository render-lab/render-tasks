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
 */
export function withLedger(ledgerOrId: string | CostLedger) {
  const ledger = typeof ledgerOrId === "string" ? ledgerOrId : ledgerOrId.ledgerId;
  return {
    /** The bound ledger id — forward this to composing tasks (e.g. agent.loop). */
    ledgerId: ledger,
    classify: (input: NoLedger<ClassifyInput>) => classify({ ...input, ledger }),
    summarize: (input: NoLedger<SummarizeInput>) => summarize({ ...input, ledger }),
    complete: (input: NoLedger<CompleteInput>) => complete({ ...input, ledger }),
    extract: (input: NoLedger<ExtractInput>) => extract({ ...input, ledger }),
    chatTurn: (input: NoLedger<ChatTurnInput>) => chatTurn({ ...input, ledger }),
    moderate: (input: NoLedger<ModerateInput>) => moderate({ ...input, ledger }),
    translate: (input: NoLedger<TranslateInput>) => translate({ ...input, ledger }),
    rerank: (input: NoLedger<RerankInput>) => rerank({ ...input, ledger }),
    embed: (input: NoLedger<EmbedInput>) => embed({ ...input, ledger }),
    costReport: (input?: { close?: boolean }) => costReport({ ledger, close: input?.close }),
  };
}
