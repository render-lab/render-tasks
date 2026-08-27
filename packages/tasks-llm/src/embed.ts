import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { finishUsage, resolveLedgerPort } from "./costLedger.js";
import {
  DEFAULT_EMBED_MODEL,
  defaultEmbedDeps,
  type EmbedDeps,
} from "./embedding.js";
import { LLM_RETRY } from "./retry.js";
import type { EmbedInput, EmbedResult } from "./types.js";

/** Raw implementation of llm.embed — batch text embeddings. */
export async function embedImpl(
  ctx: TaskContext,
  input: EmbedInput,
  deps: EmbedDeps = defaultEmbedDeps,
): Promise<EmbedResult> {
  const model = input.model ?? process.env.LLM_EMBED_MODEL ?? DEFAULT_EMBED_MODEL;
  const ledgerPort = resolveLedgerPort(input.ledger, deps.costLedger);
  if (input.texts.length === 0) {
    return { embeddings: [], model };
  }
  const res = await deps.embed({ model, texts: input.texts });
  const usage = await finishUsage({
    task: "llm.embed",
    model,
    usage: res.usage,
    ledger: input.ledger,
    port: ledgerPort,
  });
  return { embeddings: res.embeddings, model: res.model, usage };
}

/** Retry-tuned batch embeddings (one vector per input text, in input order). */
export const embed = task({ name: "llm.embed", retry: LLM_RETRY }, embedImpl);
